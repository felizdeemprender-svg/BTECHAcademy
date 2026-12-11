import { readFile } from 'fs/promises';

export interface DriveUploadResult {
  id: string;
  webViewLink: string;
  webContentLink: string;
}

export async function getOrCreateDriveFolder(
  token: string,
  folderName: string,
  parentId?: string,
): Promise<string> {
  let query = `name = '${folderName.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  query += parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`;

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!searchRes.ok) {
    throw new Error(`Error buscando carpeta en Google Drive (${searchRes.status}): ${await searchRes.text()}`);
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const metadata: Record<string, unknown> = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) metadata.parents = [parentId];

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });
  if (!createRes.ok) {
    throw new Error(`Error creando carpeta en Google Drive (${createRes.status}): ${await createRes.text()}`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadMp4ToDrive(
  filePath: string,
  fileName: string,
  token: string,
  folderId?: string,
): Promise<DriveUploadResult> {
  const cleanToken = token.trim();
  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'video/mp4',
  };
  if (folderId) metadata.parents = [folderId];

  // 1. Crear metadata
  const initRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });
  if (!initRes.ok) {
    throw new Error(`Drive init upload failed (${initRes.status}): ${await initRes.text()}`);
  }
  const { id } = (await initRes.json()) as { id: string };

  // 2. Subir binario MP4
  const fileBuffer = await readFile(filePath);
  const uploadRes = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(fileBuffer.byteLength),
    },
    body: fileBuffer,
  });
  if (!uploadRes.ok) {
    throw new Error(`Drive media upload failed (${uploadRes.status}): ${await uploadRes.text()}`);
  }

  // 3. Conceder lectura pública (requerido para publicar en Meta Graph API / reproductores)
  await fetch(`https://www.googleapis.com/drive/v3/files/${id}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  }).catch(() => null);

  // 4. Obtener enlaces finales
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${id}?fields=id,webViewLink,webContentLink`,
    { headers: { Authorization: `Bearer ${cleanToken}` } },
  );
  const meta = metaRes.ok
    ? ((await metaRes.json()) as Partial<DriveUploadResult>)
    : {};

  return {
    id,
    webViewLink: meta.webViewLink || `https://drive.google.com/file/d/${id}/view`,
    webContentLink: meta.webContentLink || `https://drive.google.com/uc?export=download&id=${id}`,
  };
}
