"""Read only the image previews in the reviewed MBW WhatsApp album."""
import json
import re
import subprocess

DOCKER = "/Applications/Docker.app/Contents/Resources/bin/docker"
DATABASE = "jpg-immich-pilot-database-1"
SERVER = "jpg-immich-pilot-immich-server-1"
ALBUM_ID = "b77905c2-2697-441d-a607-a29c18df80f5"
UUID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
MAX_BYTES = 4 * 1024 * 1024


def approved_previews():
    sql = f"""
BEGIN READ ONLY;
SELECT coalesce(json_object_agg(x.id, preview.path), '{{}}'::json)
FROM album a
JOIN album_asset aa ON aa."albumId" = a.id
JOIN asset x ON x.id = aa."assetId"
JOIN LATERAL (
    SELECT path FROM asset_file
    WHERE "assetId" = x.id AND type = 'preview'
    ORDER BY "updatedAt" DESC LIMIT 1
) preview ON true
WHERE a.id = '{ALBUM_ID}' AND a."albumName" = 'MBW - WhatsApp'
  AND a."deletedAt" IS NULL AND x."deletedAt" IS NULL
  AND NOT x."isOffline" AND x.type = 'IMAGE' AND x.visibility IN ('timeline', 'archive');
ROLLBACK;
"""
    raw = subprocess.check_output(
        [DOCKER, "exec", "-i", DATABASE, "sh", "-c",
         'exec psql -qXAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
        input=sql.encode(), timeout=8,
    )
    return {
        asset_id: path for asset_id, path in json.loads(raw).items()
        if re.fullmatch(UUID, asset_id) and re.fullmatch(
            rf"/data/thumbs/{UUID}/[0-9a-f]{{2}}/[0-9a-f]{{2}}/{asset_id}_preview\.jpe?g", path
        )
    }


def approved_photo(asset_id):
    path = approved_previews().get(asset_id)
    if not path:
        return None
    data = subprocess.check_output(
        [DOCKER, "exec", SERVER, "head", "-c", str(MAX_BYTES + 1), path],
        timeout=8,
    )
    if len(data) > MAX_BYTES or not data.startswith(b"\xff\xd8\xff") or not data.endswith(b"\xff\xd9"):
        raise ValueError("Immich photo preview unavailable")
    return data
