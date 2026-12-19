# Nexora Host 2.0

Private game-hosting control panel for one Owner and invited friends. No public billing or customer plans.

## What is in this repository

- `index.html`: responsive dashboard, Supabase password sign-in, server list, Owner-only provisioning UI, friend invitations and granular server permissions.
- `backend/`: Node.js API. Verifies Supabase access tokens, enforces Owner and per-server permissions, and connects to Pterodactyl for Minecraft server provisioning, power signals and commands.
- `supabase/schema.sql`: database tables for servers, per-server memberships and permission grants. Browser access to these tables is revoked; API uses service-role access.
- `backend/.env.example`: required provider configuration template.

## Setup

1. In Supabase, open **SQL Editor** and run the complete contents of `supabase/schema.sql`.
2. In Supabase Authentication, enable Email/password. Set the site URL and redirect URLs to the deployed Nexora Host URL. Create the Owner account yourself, then set the exact email in `OWNER_EMAIL`.
3. On the backend host, copy `backend/.env.example` to `backend/.env`. Set `SUPABASE_SERVICE_ROLE_KEY` privately. Never put this key in `index.html`, GitHub, or a public environment variable.
4. Configure the Pterodactyl API values: panel URL, application API key, client API key, Owner's Pterodactyl user ID, nest, egg, location, and allocation. The Pterodactyl API key must have only the required application permissions.
5. Run the API from the `backend` directory with `npm install` then `npm start`. Expose it over HTTPS and set `FRONTEND_ORIGIN` to the dashboard origin.
6. Serve `index.html` over HTTPS (for example, GitHub Pages or your own web host). The frontend calls the same-origin `/api` path. If frontend and API are on separate hosts, configure a reverse proxy from `/api` to the API host; do not place provider keys in frontend code.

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

The permission schema includes console, power, files, backups, plugins, configuration, and player-management grants. This first backend release wires console and power operations; file/plugin/backup/config/player APIs require a configured file/daemon provider and are not exposed as fake working controls. VPS actions remain unavailable until Proxmox integration is configured.
