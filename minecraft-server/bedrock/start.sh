#!/bin/sh
# Instala os packs One Mapas no mundo antes de iniciar o servidor Bedrock
W="/data/worlds/${LEVEL_NAME:-Bedrock level}"
mkdir -p /data/behavior_packs /data/resource_packs "$W"
cp -r /packs/behavior_packs/. /data/behavior_packs/
cp -r /packs/resource_packs/. /data/resource_packs/
cp /packs/world_behavior_packs.json /packs/world_resource_packs.json "$W/"
exec /opt/demoter-entry.sh "$@"
