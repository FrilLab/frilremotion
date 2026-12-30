Use diagram(ctx, family, ink, paper, accent) from src/video/diagram in a frame-driven canvas. Scale the context to logical pixels first. Draw links, waveforms, receipts, ISO calendar sheets, switches, devices and rings with explicit progress. Fonts and assets must already be local and ready. The helper owns no clock.

motionCatalog(trustedModule) indexes exported versioned motion contracts by componentId. Only pass build-time imports from a trusted supplier. Duplicate IDs or invalid contracts throw. Rendering stays explicit via catalog.get(id)?.render({progress, props}).

DiagramCanvas from src/video/DiagramCanvas mounts a synchronous painter inside a Remotion composition. Its paint(context, frame, fps) receives a reset context in composition pixels and a sequence-local frame. Give it an accessible label. Do not perform asynchronous loads inside the callback.
