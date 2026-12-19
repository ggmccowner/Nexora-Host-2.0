# Nexora Host 2.0

Private game-hosting control panel for one Owner and invited friends. No public billing or customer plans.

## What is in this repository

- `index.html`: responsive dashboard, Supabase password sign-in, server list, Owner-only provisioning UI, friend invitations and granular server permissions.
- `backend/`: Node.js API. Verifies Supabase access tokens, enforces Owner and per-server permissions, and connects to Pterodactyl for Minecraft server provisioning, power signals and commands.
- `supabase/schema.sql`: database tables for servers, per-server memberships and permission grants. Browser access to these tables is revoked; API uses service-role access.
- `backend/.env.example`: required provider configuration template.

## Setup

1. The Nexora Host Supabase project already has the core tables applied. For a fresh project only, review and run `supabase/schema.sql` in SQL Editor.
2. In Supabase Authentication, enable Email/password. Set the site URL and redirect URLs to the deployed Nexora Host URL. Create the Owner account yourself, then set the exact email in `OWNER_EMAIL`.
3. On the backend host, copy `backend/.env.example` to `backend/.env`. Set `SUPABASE_SERVICE_ROLE_KEY` privately. Never put this key in `index.html`, GitHub, or a public environment variable.
4. Configure the Pterodactyl API values: panel URL, application API key, client API key, Owner's Pterodactyl user ID, egg, and location. The panel selects an available allocation in that location. The Pterodactyl API key must have only the required application permissions.
5. For an on-demand development session, open the GitHub Codespace, run `cd backend && npm install && npm start`, and forward port `3000` as **Public** only if you intentionally want friends to reach it. Open the forwarded port URL; the API now serves the dashboard at `/`.
6. Codespaces can pause or stop and are not a permanent game node. A Pterodactyl Panel plus a reachable Wings node is still required for real Minecraft instance provisioning. Do not expose provider keys in frontend code.

## Important provider requirements

This code is not a hypervisor or a Minecraft node. Real Minecraft hosting requires a working Pterodactyl Panel plus Wings node, configured egg, available allocation and a panel account for the Owner. The app cannot create hardware or node capacity by itself.

VPS provisioning is not enabled yet. A Proxmox integration requires a reachable Proxmox VE cluster, scoped API token, storage/network/bridge choices, template VMID, and resource policy. Do not expose Proxmox credentials to the browser.

## Security notes

- Owner identity is checked against `OWNER_EMAIL` on every API request.
- Friend access is scoped to assigned server IDs. Each operation checks a granular permission on the backend.
- Revoking a membership deletes its permission grants.
- Use HTTPS, strong Owner credentials, restricted provider API keys, backups, and server firewall rules.
- The initial invite route creates an invitation through Supabase Auth. The friend must accept the invite and sign in with that email.
- Review and test the provider configuration before allowing real server creation. Do not use production credentials in source control.

## Current limitations

The permission schema includes console, power, files, backups, plugins, configuration, and player-management grants. This backend currently wires console and power operations; file/plugin/backup/config/player APIs still need implementation against a configured provider. VPS actions remain unavailable until Proxmox integration is configured.
