import { useState } from "react";
import { Plus, Trash2, ShieldCheck, Users as UsersIcon } from "lucide-react";
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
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

export function AccessControlPage() {
  const { has } = useSession();
  if (!has("users.manage") && !has("roles.manage")) {
    return <p className="text-sm text-muted-foreground">Sem permissão para gerenciar acessos.</p>;
  }

  return (
    <div className="animate-in space-y-10">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Controle de acesso</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Perfis definem o que cada pessoa pode ver e fazer; usuários são as contas que entram no painel.
        </p>
      </div>
      {has("roles.manage") && <RolesSection />}
      {has("users.manage") && <UsersSection />}
    </div>
  );
}

function RolesSection() {
  const { data: roles, loading, error, reload } = useAsync(listRoles, []);
  const [creating, setCreating] = useState(false);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="size-5" /> Perfis de acesso</h2>
          <p className="text-sm text-muted-foreground">Crie quantas personas forem necessárias — não há um conjunto fixo.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
          <Plus />
          Novo perfil
        </Button>
      </div>

      {loading && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">Falha ao carregar perfis: {error.message}</p>}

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
      setError("Informe o nome do perfil.");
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
      setError(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!role) return;
    if (!confirm(`Excluir o perfil "${role.name}"?`)) return;
    try {
      await deleteRole(role.id);
      onChanged();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Falha ao excluir.");
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do perfil" className="font-medium" />
        {role && !role.isSystem && (
          <Button variant="ghost" size="icon" aria-label="Excluir perfil" className="text-muted-foreground hover:text-destructive" onClick={remove}>
            <Trash2 />
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {PERMISSION_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {group.permissions.map((p) => (
                <label key={p} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent">
                  <input
                    type="checkbox"
                    checked={permissions.has(p)}
                    onChange={() => toggle(p)}
                    className="size-3.5 rounded border-border accent-primary"
                  />
                  {PERMISSION_LABELS[p]}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-end gap-2">
        {onCancel && <Button variant="ghost" size="sm" onClick={onCancel}>Cancelar</Button>}
        <Button size="sm" disabled={saving} onClick={save}>{saving ? "Salvando…" : "Salvar"}</Button>
      </div>
    </Card>
  );
}

function UsersSection() {
  const { data: users, loading, error, reload } = useAsync(listUsers, []);
  const rolesQ = useAsync(listRoles, []);
  const inspectorsQ = useAsync(listInspectors, []);
  const [creating, setCreating] = useState(false);

  async function remove(u: User) {
    if (!confirm(`Excluir o usuário "${u.name}"?`)) return;
    try {
      await deleteUser(u.id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Falha ao excluir.");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><UsersIcon className="size-5" /> Usuários</h2>
          <p className="text-sm text-muted-foreground">Contas que entram no painel web.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
          <Plus />
          Novo usuário
        </Button>
      </div>

      {loading && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">Falha ao carregar usuários: {error.message}</p>}

      <div className="space-y-2">
        {users?.map((u) => (
          <Card key={u.id} className="flex items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium">{u.name}</span>
                {!u.isActive && <Badge variant="muted">Inativo</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">{u.email} · {u.roleName}</p>
            </div>
            <Switch
              checked={u.isActive}
              onCheckedChange={async (isActive) => {
                await updateUser(u.id, { name: u.name, email: u.email, roleId: u.roleId, inspectorId: u.inspectorId, isActive });
                reload();
              }}
              aria-label="Ativo"
            />
            <Button variant="ghost" size="icon" aria-label="Excluir" className="text-muted-foreground hover:text-destructive" onClick={() => remove(u)}>
              <Trash2 />
            </Button>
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

  async function submit() {
    if (!name.trim() || !email.trim() || password.length < 8 || !roleId) {
      setError("Preencha nome, e-mail, uma senha com 8+ caracteres e um perfil.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createUser({ name: name.trim(), email: email.trim(), password, roleId, inspectorId: inspectorId || null });
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao criar usuário.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <CardHeader>
          <CardTitle>Novo usuário</CardTitle>
          <CardDescription>Cria uma conta de acesso ao painel web.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label>E-mail</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Senha</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Perfil</Label>
            <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Vincular a um inspetor (opcional — para quem usa o modo inspetor no navegador)</Label>
            <Select value={inspectorId} onChange={(e) => setInspectorId(e.target.value)}>
              <option value="">Nenhum</option>
              {inspectors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </Select>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button onClick={submit} disabled={saving}>{saving ? "Criando…" : "Criar usuário"}</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
