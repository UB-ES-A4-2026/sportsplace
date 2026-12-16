# Smoke de producción · 25/11/2026

Responsable: Asier. Seguimiento: [#252](https://github.com/UB-ES-A4-2026/sportsplace/issues/252).

Entrega del Sprint 2: `main` en `6af6eac16f41f3937504f1717778bbcca006076a` (#383), servido por el servicio de
Render de producción, https://sportsplace.onrender.com.

- `health-6af6eac.png`: `GET /api/health` responde `status: ok` con el commit `6af6eac…`, el de `main`.
- `smoke-deploy-wait-check.png`: `npm --prefix tools run deploy:wait` con ese SHA y `deploy:check` contra
  https://sportsplace.onrender.com, los dos en verde.
