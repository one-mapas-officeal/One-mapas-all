# Servidor Java Paper 1.21.1 com os plugins One Mapas
FROM itzg/minecraft-server:java21
ENV EULA=TRUE \
    TYPE=PAPER \
    VERSION=1.21.1 \
    MEMORY=2G \
    MOTD="One Mapas Official"
# a imagem copia /plugins para /data/plugins ao iniciar
COPY plugins/ /plugins/
EXPOSE 25565/tcp
