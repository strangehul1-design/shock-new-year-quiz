import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "shock-new-year-quiz-api",
		compatibilityDate: "2026-12-22",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			GAME_ROOM: bindings.durableObject({ worker: "shock-new-year-quiz-api", exportName: "GameRoom" }),
			HOST_PASSWORD: bindings.secret(),
			PRIVATE_DATA: bindings.secret(),
			ALLOWED_ORIGIN: bindings.text("https://strangehul1-design.github.io"),
		},
		exports: {
			GameRoom: exports.durableObject({ storage: "sqlite" }),
		},
	},
});
