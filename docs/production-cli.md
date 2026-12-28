# Local production CLI

Run from the checkout after `npm ci`. Each command below follows `node scripts/cli.mjs`.
Use `--result-json` for one compact JSON result on stdout, including failures. Progress stays on stderr. The existing `--json` requests JSON progress logs. Input failures exit 2, operational failures 1 and interruptions 130. Batch retains its per-item report.

```sh
capabilities --result-json
components describe step-flow --field visual
components describe canvas --field layers
motions describe slide-in
transitions list
providers list
doctor --cache-dir ./cache --output-dir ./out
project init out/demo.json --title "Phase study" --language ko-KR
project inspect examples/layers/project.json --scene intro --fields id,layers
project inspect examples/layers/project.json --prepared --tts-provider mock
project edit out/demo.json patch.json --dry-run
project edit out/demo.json patch.json --apply --backup out/before.json
```

The component catalog covers built-in JSON scene layouts. The separate installable list comes from the FrilAdd allowlist. Schema references resolve against `schema`. Provider configuration checks are local hints, without authentication, inference or model downloads. STT adapters are library APIs. Doctor reports local Chromium cache candidates and a fontconfig match where available. It cannot verify glyph coverage.

## Patch example

```json
{"operations":[
  {"op":"updateText","sceneId":"intro","value":"Orbit"},
  {"op":"addLayer","sceneId":"intro","layer":{"id":"dot","kind":"rect","width":24,"height":24,"color":"#80efbd","radius":12,"anchor":"top-right","inset":64}},
  {"op":"updateMotion","sceneId":"intro","layerId":"dot","value":{"preset":"scale-in","durationSeconds":0.4}},
  {"op":"updateTiming","sceneId":"intro","durationFrames":72}
]}
```

Use the optional top-level revision from inspect to reject stale requests. See capabilities for all operation fields. Operations run in order. Fields in changes replace whole values, including nested objects. Null deletes a field. Use updateScene for narration, transitions, sounds or media. Use replaceAsset for an inline asset ID. updateCaption addresses a zero-based explicit cue. Insertions default to the end. Set beforeId to choose a sibling. Duplicate copies the scene with newId and leaves explicit captions unchanged. Scene durationFrames sets the minimum hold. Measured audio can extend it.

Dry runs and writes validate the candidate with the project validator, JSON Schema and asset/timeline preparation. Supply the same TTS options as the render. Explicit provider selection can synthesize and populate caches even on dry runs. Plain inspect does no synthesis. Only applied changes serialize the project, using two-space JSON. The result gives changed scene IDs, order and global changes, and conservative affected windows in the new timeline. Timing changes can affect the global progress bar and adjacent transitions. An optional backup preserves exact previous bytes. A sibling lock serializes cooperating writers during revision recheck and rename. After abrupt termination check the PID before removing a stale .fril-edit.lock file.
