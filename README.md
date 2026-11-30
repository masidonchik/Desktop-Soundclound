# Cloud Deck

Cloud Deck is a desktop SoundCloud player.

## Downloads

Choose the file for your operating system from the GitHub release.

| Platform | File | How to run |
| --- | --- | --- |
| Linux (x64) | `cloud-deck-1.0.0-linux-x64.tar.xz` | Extract the archive and run `./cloud-deck` from the extracted folder. |
| Windows (x64) | `cloud-deck-1.0.0-windows-x64.exe` | Open the portable executable. |

## Building a release

With Node.js 24, run `npm ci` and then run `npm run dist:linux` on Linux or
`npm run dist:win` on Windows. The packages go into `dist/`.

On GitHub, open **Actions → Package Cloud Deck → Run workflow** to build both
packages. Download the two workflow artifacts, unzip them, and attach the
`.tar.xz` and `.exe` files to the GitHub release.
