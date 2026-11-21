// Extends app.json: wires Firebase (FCM) for remote push when its config is
// available — either an EAS file secret `GOOGLE_SERVICES_JSON` (preferred: no
// file in git) or a local ./google-services.json. Without it the app builds
// fine and falls back to local notifications only.
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const local = path.join(__dirname, "google-services.json");
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? "./google-services.json" : undefined);
  if (!googleServicesFile) return config;
  return { ...config, android: { ...config.android, googleServicesFile } };
};
