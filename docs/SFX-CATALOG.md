# Sound effects: metadata and local packs

Existing built-in sound effects are unchanged. Their catalog and asset folder do
not provide a per-file source/rights ledger in the reviewed revision; the code
license alone does not establish the license of each audio file. Audit those
files separately before redistributing or commercially releasing them.

The optional source index in the Sound Effects tab lists six source pages
whose authors declare CC0 on the individual pages (checked 2026-12-25).
No audio is bundled, generated, previewed, or fetched by this catalog.
See the exact source URL and creator on each entry, the
[CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/) and
[legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en).
CC0 permits copyright-related commercial reuse and redistribution, with no
required attribution; retaining creator/source metadata is good practice.
The uploader's declaration is not independent verification of third-party
rights. Avoid music, sampled commercial sounds, voice/personality claims and
material with uncertain origin. Re-check the actual source before release.

Freesound's [FAQ](https://freesound.org/help/faq/) distinguishes asset licensing
from platform use; its [API terms](https://freesound.org/docs/api/terms_of_use.html)
require a commercial license for commercial API usage, and its
[site terms](https://freesound.org/help/tos_web/) place restrictions on portal
commercial use. The catalog does not use an API, scrape, stream or download any
audio. Obtain local files through authorized means.

## Local pack index

The user (or an authorized curator) supplies a JSON file and the actual local
files. Version 1 permits 1–50 declared nonmusical CC0 entries, max 32 MiB per
file and 128 MiB total. Each entry has a creator, public HTTPS source page,
safe exact filename, CC0 license URL, and lowercase SHA-256 of the corresponding
local file. Example schema (fictional hash, NOT a real importable audio asset):

```json
{
  "format": "openchatcut-sfx-pack@1",
  "entries": [
    {
      "kind": "sfx",
      "title": "Example sound effect",
      "creator": "Example author",
      "sourceUrl": "https://example.org/sfx",
      "license": "CC0-1.0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
      "filename": "example.wav",
      "sha256": "0000000000000000000000000000000000000000000000000000000000000000"
    }
  ]
}
```

Library → Sound Effects → External SFX sources & local packs → open index →
choose the corresponding local files → acknowledge the rights and sound type →
verify and import. Turn off automatic transcription in Settings first: SFX
should not invoke speech analysis. The adapter checks every selected file's
hash before the first import; regular media-pool ingest still validates and
handles the media. A hash only proves byte identity, not a license or actual
audio content. No automatic rights badge is attached to imported media; retain
the index alongside the project as the provenance record. A runtime media
error can leave a partially imported pack; the UI reports completion count and
clears the selection to avoid accidental duplicate retries.

Sonniss GDC sounds are not a redistributable asset catalog: its [bundle license](https://sonniss.com/gdc-bundle-license/)
excludes distributing as sound-effects packs. Kenney's UI/impact packs remain
research candidates until the actual source asset license is confirmed.
