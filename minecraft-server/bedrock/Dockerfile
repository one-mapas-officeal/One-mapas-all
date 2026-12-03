# Bedrock Dedicated Server com os packs One Mapas
FROM itzg/minecraft-bedrock-server
ENV EULA=TRUE \
    SERVER_NAME="One Mapas Official" \
    TEXTUREPACK_REQUIRED=true
COPY packs/ /packs/
COPY --chmod=755 start.sh /start.sh
ENTRYPOINT ["/start.sh"]
EXPOSE 19132/udp
