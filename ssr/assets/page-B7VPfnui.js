import { E as __toESM, b as require_react, t as require_jsx_runtime, u as useSearchParams } from "../index.js";
//#region app/unsubscribe/page.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function UnsubscribePage() {
	const params = useSearchParams();
	const [state, setState] = (0, import_react.useState)("idle");
	const token = params.get("token") ?? "";
	async function leave() {
		setState("saving");
		try {
			if (!(await fetch("/api/unsubscribe", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ token })
			})).ok) throw new Error();
			setState("done");
		} catch {
			setState("error");
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "plain-office",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "window-kicker",
				children: "CUTE CITY · MAILROOM EXIT"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", { children: [
				"LEAVE",
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("br", {}),
				"CITY MAIL."
			] }),
			state === "done" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "You are off the dispatch list. No argument, no dark pattern." }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "This stops future Cute City and Noter release mail for this address." }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: leave,
					disabled: !token || state === "saving",
					children: state === "saving" ? "STAMPING…" : "UNSUBSCRIBE →"
				}),
				state === "error" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					role: "alert",
					children: "That exit token did not work. Reply to any dispatch and we will remove it manually."
				}) : null
			] })
		] })
	});
}
//#endregion
export { UnsubscribePage as default };