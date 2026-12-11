# Fastoria Studio Desktop

Aplicación de escritorio (Electron) que abre la web de **Fastoria** e inyecta el puente local `window.fastoriaDesktop` para renderizar videos e **Infografías Animadas HTML** directamente en la PC del tutor (0 créditos de render) y subir el MP4 final a Google Drive.

## Desarrollo local

1. Levantar la app web de Fastoria en la raíz del proyecto (`npm run dev` en `http://localhost:9002`).
2. Instalar dependencias y arrancar Desktop:

```bash
cd desktop
npm install
npm run dev
```

## Variables de entorno opcionales

- `FASTORIA_APP_URL`: URL que carga la ventana principal (por defecto `https://fastoria.com.ar`; en `npm run dev` usa `http://localhost:9002`).
- `FASTORIA_GOOGLE_OAUTH_CLIENT_ID`: Client ID de Google OAuth (tipo Desktop App) para renovar el token de Google Drive vía navegador del sistema.

## Compilar instalador Windows y publicar en GitHub Releases

```bash
cd desktop
npm run build:win
```

Para publicar un release oficial con soporte de actualización automática (`electron-updater`):

```bash
GH_TOKEN=<github-token> npm run release:win
```
