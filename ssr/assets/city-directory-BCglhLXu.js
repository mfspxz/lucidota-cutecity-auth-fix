import { E as __toESM, b as require_react, t as require_jsx_runtime } from "../index.js";
import { t as NavGroupsList } from "./nav-groups-C9pJ4yu2.js";
//#region app/_components/city-directory.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function CityDirectory({ current }) {
	const [open, setOpen] = (0, import_react.useState)(false);
	const panelId = (0, import_react.useId)();
	const rootRef = (0, import_react.useRef)(null);
	const triggerRef = (0, import_react.useRef)(null);
	const close = (returnFocus) => {
		setOpen(false);
		if (returnFocus) triggerRef.current?.focus();
	};
	(0, import_react.useEffect)(() => {
		if (!open) return;
		const onKeyDown = (event) => {
			if (event.key === "Escape") close(true);
		};
		const onPointerDown = (event) => {
			if (!rootRef.current || rootRef.current.contains(event.target)) return;
			close(false);
		};
		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("pointerdown", onPointerDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("pointerdown", onPointerDown);
		};
	}, [open]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "city-directory",
		ref: rootRef,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
			type: "button",
			ref: triggerRef,
			className: "city-directory-trigger",
			"aria-expanded": open,
			"aria-controls": panelId,
			"aria-haspopup": "true",
			onClick: () => setOpen((value) => !value),
			children: "CITY DIRECTORY"
		}), open ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			id: panelId,
			role: "region",
			"aria-label": "City Directory — full site navigation",
			className: "city-directory-panel",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "city-directory-note",
				children: "For people with somewhere to be."
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NavGroupsList, {
				current,
				onLinkClick: () => close(false)
			})]
		}) : null]
	});
}
//#endregion
export { CityDirectory };