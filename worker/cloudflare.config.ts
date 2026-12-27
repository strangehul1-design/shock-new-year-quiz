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
			HOST_PASSWORD_HASH: bindings.text("fb23b2772d93a37aa9e0864a282488214c321da1dd0b4f0b9159d7a35880bd95"),
			PRIVATE_DATA: bindings.secret(),
			ALLOWED_ORIGIN: bindings.text("https://strangehul1-design.github.io"),
		},
		exports: {
			GameRoom: exports.durableObject({ storage: "sqlite" }),
		},
	},
});
