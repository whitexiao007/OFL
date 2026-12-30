# Build and check Open Flight Lab

The full app uses Python 3.10+ and the standard library for packaging. No Node installation, CDN, model download, cloud account or local fluid solver is needed to run it. Use a current browser with WebGL 2 and support for gzip decompression streams. Hardware acceleration helps on phones.

## Rebuild the viewer

From the top of a clean checkout, run these commands.

```sh
python3 -B app/build.py --self-test
python3 -B app/build.py --out build
python3 -B tools/check_app.py --self-test
python3 -B tools/check_app.py build
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/site
```

Visit [the local page](http://localhost:8000/). Stop the server with Ctrl+C. Or open `build/open-flight-lab.html` directly. The builder refuses a nonempty output directory. Choose a fresh one with `--out` after editing the source.

* [The offline checker](../tools/check_app.py) compares every compressed pack between the two editions, decodes each member and checks its contents against the source.
* [app/page.html](../app/page.html) contains the controls, help, loader and notices. The build inserts an asset index at its bundle marker.
* [app/manifest.json](../app/manifest.json) maps module and data names to source files in [app/src](../app/src/). Names in the virtual filesystem can differ from their paths on disk. The Three.js modules are included here.
* The hosted version requests six packs as needed. The portable HTML embeds the same packs. The application checks the original file sizes and SHA-256 digests. The dedicated offline build blocks network fetches. Following a link to an external resource still opens that site.
* For byte comparisons use the same Python and compression library. Equivalent data can have different compressed bytes across environments.

To check a downloaded copy from the repository root on Linux, run `(cd downloads && sha256sum -c SHA256SUMS)`. On macOS use `(cd downloads && shasum -a 256 -c SHA256SUMS)`.

## Exercise the three modes

1. Start **Crossing** without touching the controls. Try the camera and cutaway. After a settled landing, inspect the doors and cabin.
2. Reset and press Lift in **Pilot**. Watch the outlet bars and air use change. Toggle mist to see which layer is graphical.
3. Open **OpenFOAM**. Scrub to inversion, choose a different slice and inspect a floor map at touchdown. Choose Flight and then **Pilot from here**. The live controls should respond from the saved pose.
4. Repeat in the single HTML file without connectivity. The app should load without a server. Some phone file previewers do not execute JavaScript. The hosted link works in a full browser.

## Package the full offline lab

The [portable ZIP](../downloads/open-flight-lab.zip) contains one file, [open-flight-lab.html](../downloads/open-flight-lab.html). Source hosting sites can show HTML as text, so use the ZIP for a direct download. The packager checks that all six embedded packs and the notices are present. It refuses to overwrite a file.

```sh
python3 -B tools/package_offline.py --self-test
python3 -B tools/package_offline.py build/open-flight-lab.html build/open-flight-lab.zip
```

## Rebuild the starter archive

```sh
python3 -B tools/package_starter.py --self-test
python3 -B tools/package_starter.py --out build/flight-lab-skills.zip
cd starter
python3 -B lab.py plan
python3 -B lab.py reproduce
python3 -B lab.py verify
```

The packager reads the [starter checksums](../starter/SHA256SUMS), refuses changed or missing files and writes a new archive only. It never includes a reader’s run directory. The optional [OpenFOAM instructions](../starter/skills/openfoam-jet-floor/references/case.md) are for the small slot-jet study.

## Host the full app

Publish **only** `build/site/` over HTTPS. Keep the folder containing the six binary packs next to the HTML. Serve `.bin` as `application/octet-stream` and leave their internal compression intact. Revalidate the entry page when deploying a new version. The hash in each pack directory name allows long-lived caching of immutable content.

The optional [Dockerfile](../Dockerfile) uses a pinned NGINX image and a non-root user. Run the app build above before building the image.

```sh
docker build -t open-flight-lab .
docker run --rm --read-only --tmpfs /tmp:rw,nosuid,nodev,size=16m -p 127.0.0.1:8080:8080 open-flight-lab
```

Visit [port 8080](http://localhost:8080/). This container serves static files. Simulation, rendering and recorded-data decoding run in the browser. When sharing the full lab, retain the [credits and noncommercial visual license](../CREDITS.md).
