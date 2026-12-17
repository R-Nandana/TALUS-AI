# TALUS Deployment

## Vercel demonstration

`vercel.json` builds the React application and packages the FastAPI
serverless entry. The Vercel demonstration uses temporary SQLite storage and
must not be used as durable production persistence.

Set:

- `VITE_TALUS_API_URL=/api`
- `TALUS_AUTH_SECRET`
- `TALUS_CORS_ORIGINS`

## Render

`render.yaml` defines a Docker service that serves React and FastAPI together.
Set `TALUS_DATABASE_URL` to a managed PostgreSQL database. Keep secrets outside
Git and provide `TALUS_ADMIN_PASSWORD` through the Render secret setting.

## Research artifacts

The Vercel function includes only the necessary persisted benchmark artifacts.
`.vercelignore` preserves these files while excluding raw datasets and
development-only directories.

## Verification

Before deployment:

1. Run the Python suite.
2. Run frontend type checking and production build.
3. Verify `/api/health`.
4. Verify assessment and report URLs on the preview deployment.

