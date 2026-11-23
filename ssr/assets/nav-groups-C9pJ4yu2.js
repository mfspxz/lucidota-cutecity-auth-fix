import { t as require_jsx_runtime } from "../index.js";
import { t as Link } from "./link-B7_01Hzq.js";
//#region lib/site-nav.ts
var navGroups = [
	{
		heading: "EXPLORE",
		links: [
			{
				href: "/",
				label: "First Address",
				ready: true
			},
			{
				href: "/city",
				label: "City Map",
				ready: true
			},
			{
				href: "/about",
				label: "Residents / About",
				ready: true
			}
		]
	},
	{
		heading: "WORK",
		links: [
			{
				href: "/portfolio",
				label: "Portfolio",
				ready: true
			},
			{
				href: "/blog",
				label: "Blog",
				ready: true
			},
			{
				href: "/releases",
				label: "Releases",
				ready: true
			}
		]
	},
	{
		heading: "HELP DESK",
		links: [
			{
				href: "/faq",
				label: "FAQ",
				ready: true
			},
			{
				href: "/contact",
				label: "Contact",
				ready: true
			},
			{
				href: "/accessibility",
				label: "Accessibility",
				ready: true
			},
			{
				href: "/privacy",
				label: "Privacy",
				ready: true
			}
		]
	}
];
//#endregion
//#region app/_components/nav-groups.tsx
var import_jsx_runtime = require_jsx_runtime();
function readyNavGroups() {
	return navGroups.map((group) => ({
		...group,
		links: group.links.filter((link) => link.ready)
	})).filter((group) => group.links.length > 0);
}
function NavGroupsList({ current, onLinkClick }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
		className: "site-nav-groups",
		children: readyNavGroups().map((group) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "site-nav-heading",
			children: group.heading
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { children: group.links.map((link) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
			href: link.href,
			"aria-current": link.href === current ? "page" : void 0,
			onClick: onLinkClick,
			children: link.label
		}) }, link.href)) })] }, group.heading))
	});
}
//#endregion
export { readyNavGroups as n, NavGroupsList as t };