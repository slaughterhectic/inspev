import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Trash2, ShieldCheck, Users as UsersIcon } from "lucide-react";
import {
  PERMISSION_GROUPS,
  type Permission,
  type Role,
  type User,
} from "@inspev/schema";
import {
  createRole,
  createUser,
  deleteRole,
  deleteUser,
  listInspectors,
  listRoles,
  listUsers,
  updateRole,
  updateUser,
} from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Portal } from "@/components/ui/portal";

const PERMISSION_GROUP_KEY: Record<string, string> = {
  "Checklists": "permissionGroup.checklists",
  "Ordens de serviço": "permissionGroup.workOrders",
  "Inspeções": "permissionGroup.inspections",
  "Laudos e certificados": "permissionGroup.laudosCertificates",
  "Qualidade": "permissionGroup.quality",
  "Cadastros": "permissionGroup.registries",
  "Administração": "permissionGroup.administration",
};

export function AccessControlPage() {
  const { t } = useTranslation();
  const { has } = useSession();
  if (!has("users.manage") && !has("roles.manage")) {
    return <p className="text-sm text-muted-foreground">{t("common.noPermission")}</p>;
  }

  return (
    <div className="animate-in space-y-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("accessControl.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("accessControl.subtitle")}
        </p>
      </div>
      {has("roles.manage") && <RolesSection />}
      {has("users.manage") && <UsersSection />}
    </div>
  );
}

function RolesSection() {
  const { t } = useTranslation();
  const { data: roles, loading, error, reload } = useAsync(listRoles, []);
  const [creating, setCreating] = useState(false);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="size-5" /> {t("accessControl.rolesTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("accessControl.rolesSubtitle")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
          <Plus />
          {t("accessControl.newRole")}
        </Button>
      </div>

      {loading && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">{t("accessControl.loadRolesError", { message: error.message })}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        {roles?.map((role) => <RoleCard key={role.id} role={role} onChanged={reload} />)}
        {creating && (
          <RoleCard
            role={null}
            onChanged={() => {
              setCreating(false);
              reload();
            }}
            onCancel={() => setCreating(false)}
          />
        )}
      </div>
    </section>
  );
}

function RoleCard({ role, onChanged, onCancel }: { role: Role | null; onChanged: () => void; onCancel?: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(role?.name ?? "");
  const [permissions, setPermissions] = useState<Set<Permission>>(new Set(role?.permissions ?? []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(p: Permission) {
    setPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  }

  async function save() {
    if (!name.trim()) {
      setError(t("accessControl.nameMissing"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = { name: name.trim(), permissions: [...permissions] };
      if (role) await updateRole(role.id, input);
      else await createRole(input);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accessControl.saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!role) return;
    if (!confirm(t("accessControl.deleteRoleConfirm", { name: role.name }))) return;
    try {
      await deleteRole(role.id);
      onChanged();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("accessControl.deleteError"));
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("accessControl.namePlaceholder")} className="font-medium" />
        {role && !role.isSystem && (
          <Button variant="ghost" size="icon" aria-label={t("accessControl.deleteRole")} className="text-muted-foreground hover:text-destructive" onClick={remove}>
            <Trash2 />
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {PERMISSION_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t(PERMISSION_GROUP_KEY[group.label] ?? group.label)}</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {group.permissions.map((p) => (
                <label key={p} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent">
                  <input
                    type="checkbox"
                    checked={permissions.has(p)}
                    onChange={() => toggle(p)}
                    className="size-3.5 rounded border-border accent-primary"
                  />
                  {t(`permission.${p}`)}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-end gap-2">
        {onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>{t("common.cancel")}</Button>}
        <Button size="sm" disabled={saving} onClick={save}>{saving ? t("common.saving") : t("common.save")}</Button>
      </div>
    </Card>
  );
}

function UsersSection() {
  const { t } = useTranslation();
  const { data: users, loading, error, reload } = useAsync(listUsers, []);
  const rolesQ = useAsync(listRoles, []);
  const inspectorsQ = useAsync(listInspectors, []);
  const [creating, setCreating] = useState(false);

  async function remove(u: User) {
    if (!confirm(t("accessControl.deleteUserConfirm", { name: u.name }))) return;
    try {
      await deleteUser(u.id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("accessControl.deleteError"));
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><UsersIcon className="size-5" /> {t("accessControl.usersTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("accessControl.usersSubtitle")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
          <Plus />
          {t("accessControl.newUser")}
        </Button>
      </div>

      {loading && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">{t("accessControl.loadUsersError", { message: error.message })}</p>}

      <div className="space-y-2">
        {users?.map((u) => (
          <Card key={u.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium">{u.name}</span>
                {!u.isActive && <Badge variant="muted">{t("checklists.inactive")}</Badge>}
              </div>
              <p className="truncate text-sm text-muted-foreground">{u.email} · {u.roleName}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Switch
                checked={u.isActive}
                onCheckedChange={async (isActive) => {
                  await updateUser(u.id, { name: u.name, email: u.email, roleId: u.roleId, inspectorId: u.inspectorId, isActive });
                  reload();
                }}
                aria-label={t("accessControl.active")}
              />
              <Button variant="ghost" size="icon" aria-label={t("common.delete")} className="text-muted-foreground hover:text-destructive" onClick={() => remove(u)}>
                <Trash2 />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {creating && (
        <NewUserModal
          roles={rolesQ.data ?? []}
          inspectors={inspectorsQ.data ?? []}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
    </section>
  );
}

function NewUserModal({
  roles,
  inspectors,
  onClose,
  onCreated,
}: {
  roles: Role[];
  inspectors: { id: string; name: string }[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [inspectorId, setInspectorId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  async function submit() {
    if (!name.trim() || !email.trim() || password.length < 8 || !roleId) {
      setError(t("accessControl.submitMissingFields"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createUser({ name: name.trim(), email: email.trim(), password, roleId, inspectorId: inspectorId || null });
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accessControl.createError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="w-full max-w-md border-border/80 bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <CardHeader>
          <CardTitle>{t("accessControl.newUserTitle")}</CardTitle>
          <CardDescription>{t("accessControl.newUserSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("inspectors.name")}</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("inspectors.email")}</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("login.password")}</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("accessControl.roleLabel")}</Label>
            <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("accessControl.linkInspector")}</Label>
            <Select value={inspectorId} onChange={(e) => setInspectorId(e.target.value)}>
              <option value="">{t("accessControl.noneOption")}</option>
              {inspectors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </Select>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
            <Button onClick={submit} disabled={saving}>{saving ? t("accessControl.creating") : t("accessControl.createUser")}</Button>
          </div>
        </CardContent>
      </Card>
    </div>
    </Portal>
  );
}
