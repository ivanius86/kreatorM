"use strict";
// Minimal static-markup DOM boundary for Node tests. No layout/browser claims.
module.exports = function shellDOM(root, makeNode, host, options = {}) {
  const nodes = [], stack = [];
  const markup = root.MentorJournalEditorShell.markup();
  const matches = (node, selector) => selector.split(",").some((part) => {
    const query = part.trim();
    const tag = query.match(/^[a-z][\w-]*/i)?.[0];
    if (tag && node.tagName !== tag.toUpperCase()) return false;
    const id = query.match(/#([\w-]+)/)?.[1];
    if (id && node.getAttribute("id") !== id) return false;
    const cssClass = query.match(/\.([\w-]+)/)?.[1];
    if (cssClass && !String(node.getAttribute("class") || "").split(/\s+/).includes(cssClass)) return false;
    return [...query.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, name, value]) =>
      value === undefined ? node.getAttribute(name) !== null : node.getAttribute(name) === value);
  });
  const descendants = (parent) => nodes.filter((node) => node !== parent && parent.contains(node));
  let shell;
  for (const match of markup.matchAll(/<(\/?)([\w-]+)([^>]*?)>/g)) {
    const [, closing, tag, attrs] = match;
    if (closing) { stack.pop(); continue; }
    const node = makeNode();
    node.tagName = tag.toUpperCase();
    node.parentElement = stack.at(-1) || host;
    node.contains = (target) => {
      for (let candidate = target; candidate; candidate = candidate.parentElement) {
        if (candidate === node) return true;
      }
      return false;
    };
    node.querySelectorAll = (selector) => descendants(node).filter((child) => matches(child, selector));
    node.querySelector = (selector) => node.querySelectorAll(selector)[0] || null;
    node.closest = (selector) => {
      for (let candidate = node; candidate && candidate !== host; candidate = candidate.parentElement) {
        if (matches(candidate, selector)) return candidate;
      }
      return null;
    };
    node.scrollCalls = 0;
    node.scrollIntoView = () => { node.scrollCalls++; };
    const focus = node.focus;
    node.focus = () => {
      for (let candidate = node; candidate && candidate !== host; candidate = candidate.parentElement) {
        if (candidate.hidden || candidate.disabled) return;
      }
      focus.call(node);
    };
    for (const [, name, value = ""] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
      node.setAttribute(name, value);
      if (name.startsWith("data-")) node.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
      if (name === "hidden" || name === "disabled") node[name] = true;
    }
    nodes.push(node);
    shell ||= node;
    if (!attrs.endsWith("/") && !["input", "img", "br", "hr"].includes(tag)) stack.push(node);
  }
  const workspace = makeNode();
  workspace.clientWidth = options.workspaceWidth ?? 1100;
  return {
    shell, workspace, nodes,
    action(name, tool, chooser = false) {
      const parent = chooser ? shell.querySelector('[data-panel="journal-tool-chooser"]') : shell;
      return parent.querySelectorAll(`[data-journal-shell-action="${name}"]`)
        .find((node) => !tool || node.dataset.shellTool === tool);
    }
  };
};
