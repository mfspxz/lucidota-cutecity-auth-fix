import { t as require_jsx_runtime } from "../index.js";
import { t as Link } from "./link-B7_01Hzq.js";
//#region app/error.tsx
var import_jsx_runtime = require_jsx_runtime();
function Error({ reset }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "plain-office",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "window-kicker",
				children: "CUTE CITY · CIVIC FAULT"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", { children: [
				"THE OFFICE",
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("br", {}),
				"JAMMED."
			] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Something behind the counter tripped. It's us, not you. The clerk is filing an incident; try the door again in a moment." }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				className: "admin-action",
				type: "button",
				onClick: reset,
				children: "TRY THIS PAGE AGAIN →"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "doc-links",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					href: "/",
					children: "Back to the First Address"
				})
			})
		] })
	});
}
//#endregion
export { Error as default };