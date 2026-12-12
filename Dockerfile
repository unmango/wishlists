# syntax=docker/dockerfile:1
FROM oven/bun:1.4.5-slim AS web

WORKDIR /work
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY vite.config.ts tsconfig*.json index.html ./
# A directory source copies its contents, so public/ needs its own line to keep the folder.
COPY public/ ./public/
COPY src/web/ ./src/web/

RUN bun run build

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:11.0-resolute AS api
ARG CONFIGURATION=Release

RUN apt-get update && apt-get install -y --no-install-recommends \
	clang zlib1g-dev \
	&& rm -rf /var/lib/apt/lists/*

WORKDIR /work
COPY src/UnMango.Wishlists.Api/packages.lock.json .
COPY src/UnMango.Wishlists.Api/*.csproj .
# TODO: https://github.com/dotnet/sdk/issues/40517
RUN dotnet restore --locked-mode

COPY src/UnMango.Wishlists.Api/ ./
COPY --from=web /work/dist ./wwwroot

# CI passes the release version, so /api/version matches the image tag. Declared here so it keeps the layers above cached.
ARG VERSION=0.0.0
RUN dotnet publish \
    --no-restore \
    --configuration $CONFIGURATION \
    -p:Version=$VERSION \
    --output /out

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/aspnet:11.0-resolute AS app
# The content root is the working directory, so without this ASP.NET looks for
# /wwwroot instead of /app/wwwroot and serves 404 for the web app.
WORKDIR /app
COPY --from=api /out /app
ENTRYPOINT ["/app/UnMango.Wishlists.Api"]
