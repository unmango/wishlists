{
  pkgs ? import <nixpkgs> { },
  bun2nix,
  nix2container,
}:
let
  sharedMeta = with pkgs.lib; {
    license = licenses.mit;
    maintainers = [
      {
        name = "Erik Rasmussen";
        email = "erik.rasmussen@unmango.dev";
      }
    ];
  };
  web = bun2nix.mkDerivation {
    packageJson = ./package.json;
    src = pkgs.lib.cleanSource ./.;
    bunDeps = bun2nix.fetchBunDeps {
      bunNix = ./src/web/bun.nix;
    };

    buildPhase = ''
      bun run build
    '';

    installPhase = ''
      mkdir -p $out/wwwroot
      cp -r dist/* $out/wwwroot
    '';

    meta = {
      description = "Wishlists Web Application";
      inherit (sharedMeta) license maintainers;
    };
  };
  api = pkgs.buildDotnetModule {
    pname = "api";
    # release-please keeps package.json at the release version; /api/version reports it.
    inherit (builtins.fromJSON (builtins.readFile ./package.json)) version;
    src = pkgs.lib.cleanSource ./.;

    dotnet-sdk = pkgs.dotnetCorePackages.sdk_11_0;
    dotnet-runtime = pkgs.dotnetCorePackages.aspnetcore_11_0;
    projectFile = "src/UnMango.Wishlists.Api/UnMango.Wishlists.Api.csproj";
    nugetDeps = ./src/UnMango.Wishlists.Api/nix-deps.json;

    # global.json pins a newer SDK patch than nixpkgs may ship; the SDK above is what we build with.
    # The local tools (minver, jb) aren't needed to build and aren't in nugetDeps.
    postPatch = ''
      rm -f global.json .config/dotnet-tools.json
    '';

    meta = {
      description = "Wishlists API";
      inherit (sharedMeta) license maintainers;
    };
  };
  app = pkgs.buildEnv {
    name = "wishlists";
    paths = [
      web
      api
    ];
  };
  docker = nix2container.buildImage {
    name = "wishlists-docker";
    tag = "latest";
    copyToRoot = app;

    config = {
      Cmd = [ "/bin/UnMango.Wishlists.Api" ];
    };

    meta = {
      description = "Docker image for the Wishlists application";
      inherit (sharedMeta) license maintainers;
    };
  };
in
{
  inherit
    api
    app
    docker
    web
    ;
}
