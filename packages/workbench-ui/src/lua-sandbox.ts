import {
  ELEMENT_TYPES,
  defaultStyleForElement,
  type CustomStyleDef,
  type ElementNode,
  type ElementType,
} from '@echochamber/factorio-menu-designer';
import type { LuaEngine, LuaFactory } from 'wasmoon';

const VALID_ELEMENT_TYPES: ReadonlySet<string> = new Set(ELEMENT_TYPES);
const MAX_LIVE_NODES = 2000;
const MAX_STRING_LEN = 16384;
const MAX_DROPDOWN_ITEMS = 500;
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export type GuiEventName =
  | 'on_gui_click'
  | 'on_gui_checked_state_changed'
  | 'on_gui_selection_state_changed'
  | 'on_gui_selected_tab_changed'
  | 'on_gui_text_changed'
  | 'on_gui_confirmed'
  | 'on_gui_value_changed'
  | 'on_gui_elem_changed'
  | 'on_gui_closed';

export const GUI_EVENT_IDS: Readonly<Record<GuiEventName, number>> = {
  on_gui_click: 1,
  on_gui_checked_state_changed: 2,
  on_gui_selection_state_changed: 3,
  on_gui_selected_tab_changed: 4,
  on_gui_text_changed: 5,
  on_gui_confirmed: 6,
  on_gui_value_changed: 7,
  on_gui_elem_changed: 8,
  on_gui_closed: 9,
};

export interface SandboxLogEntry {
  level: 'info' | 'event' | 'print' | 'error';
  message: string;
}

export interface RuntimeNode {
  id: number;
  parent: RuntimeNode | null;
  valid: boolean;
  node: ElementNode;
  children: RuntimeNode[];
}

export interface SandboxBuildResult {
  ok: boolean;
  error: string | null;
  handlerCount: number;
  logs: SandboxLogEntry[];
}

export interface SandboxEventResult {
  ok: boolean;
  mutated: boolean;
  error: string | null;
  logs: SandboxLogEntry[];
}

interface SandboxLuaEntrypoints {
  load_ui: (controlLua: string, fnName: string) => void;
  run_guarded: (code: string, chunkName: string) => void;
  dispatch: (eventId: number, nodeId: number, extra: Record<string, unknown>) => boolean;
  count_handlers: () => number;
}

let cachedFactoryPromise: Promise<LuaFactory> | null = null;
let configuredWasmUrl: string | undefined;

/**
 * Configures the URL for wasmoon's glue.wasm binary (called by browser hosts with Vite ?url
 * assets or VS Code webviews with webview.asWebviewUri; Node/Vitest leaves it undefined).
 */
export function setLuaWasmUrl(url: string | undefined): void {
  if (configuredWasmUrl === url) return;
  configuredWasmUrl = url;
  cachedFactoryPromise = null;
}

function getLuaFactory(): Promise<LuaFactory> {
  if (!cachedFactoryPromise) {
    const wasmUrl = configuredWasmUrl;
    cachedFactoryPromise = import('wasmoon')
      .then(({ LuaFactory: Ctor }) => (wasmUrl ? new Ctor(wasmUrl) : new Ctor()))
      .catch((err) => {
        cachedFactoryPromise = null;
        throw err;
      });
  }
  return cachedFactoryPromise;
}

function clampString(s: string): string {
  return s.length > MAX_STRING_LEN ? `${s.slice(0, MAX_STRING_LEN)}...` : s;
}

function formatFactorioString(val: unknown, depth = 0): string {
  if (depth > 8 || val === null || val === undefined) return '';
  if (typeof val === 'string') return clampString(val);
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) {
    if (!val.length) return '';
    if (val[0] === '') return clampString(val.slice(1).map((x) => formatFactorioString(x, depth + 1)).join(''));
    const [key, ...args] = val;
    const head = formatFactorioString(key, depth + 1);
    return clampString(args.length ? `${head}(${args.map((x) => formatFactorioString(x, depth + 1)).join(', ')})` : head);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const numericKeys = Object.keys(obj)
      .filter((k) => /^\d+$/.test(k))
      .map(Number)
      .sort((a, b) => a - b);
    if (numericKeys.length) {
      const arr = numericKeys.map((k) => obj[String(k)]);
      return formatFactorioString(arr, depth + 1);
    }
  }
  return clampString(String(val));
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.slice(0, MAX_DROPDOWN_ITEMS).map((x) => formatFactorioString(x));
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    return Object.keys(obj)
      .filter((k) => /^\d+$/.test(k))
      .map(Number)
      .sort((a, b) => a - b)
      .slice(0, MAX_DROPDOWN_ITEMS)
      .map((k) => formatFactorioString(obj[String(k)]));
  }
  return [];
}

function toPlainObject(val: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);
  if (!val || typeof val !== 'object' || Array.isArray(val)) return out;
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

const LUA_BOOTSTRAP = `
-- Capture all host bridges and sensitive stdlib handles as private upvalues, then scrub _G.
local _add = __fui_add; __fui_add = nil
local _add_tab = __fui_add_tab; __fui_add_tab = nil
local _clear = __fui_clear; __fui_clear = nil
local _destroy = __fui_destroy; __fui_destroy = nil
local _get = __fui_get; __fui_get = nil
local _find_child = __fui_find_child; __fui_find_child = nil
local _set = __fui_set; __fui_set = nil
local _item_op = __fui_item_op; __fui_item_op = nil
local _log = __fui_log; __fui_log = nil
local _sethook = debug and debug.sethook or nil
local _raw_load = load
local _loaded = {}

-- Lock down the Lua VM environment so untrusted scripts cannot access OS, IO, debug, bytecode, or host bridges.
debug = nil
io = nil
dofile = nil
loadfile = nil
if os then
  os = {
    clock = os.clock,
    time = os.time,
    date = os.date,
    difftime = os.difftime,
  }
end
package = { loaded = _loaded }
require = function(name)
  local m = _loaded[name]
  if m ~= nil then return m end
  error("module '" .. tostring(name) .. "' not found in browser sandbox", 2)
end
load = function(chunk, chunkname, _mode, env)
  return _raw_load(chunk, chunkname, "t", env or _G)
end

local _handlers = {}
local _cache = setmetatable({}, { __mode = "v" })
local _instr_limit = 500000

local function _with_guard(fn)
  local ok, res
  if _sethook then
    _sethook(function()
      error("Lua execution timed out (instruction limit exceeded)", 2)
    end, "", _instr_limit)
    ok, res = pcall(fn)
    _sethook()
  else
    ok, res = pcall(fn)
  end
  if not ok then
    error(res, 0)
  end
  return res
end

local function _serialize(v, depth)
  depth = depth or 0
  local t = type(v)
  if t == "string" then return string.format("%q", v) end
  if t == "number" or t == "boolean" or t == "nil" then return tostring(v) end
  if t ~= "table" then return tostring(v) end
  if depth > 3 then return "{...}" end
  local parts = {}
  local is_arr = true
  local n = 0
  for k in pairs(v) do
    n = n + 1
    if type(k) ~= "number" or k ~= n then is_arr = false; break end
  end
  if is_arr then
    for i = 1, #v do parts[#parts + 1] = _serialize(v[i], depth + 1) end
  else
    for k, val in pairs(v) do
      local ks = (type(k) == "string" and k:match("^[%a_][%w_]*$")) and k or ("[" .. _serialize(k, depth + 1) .. "]")
      parts[#parts + 1] = ks .. " = " .. _serialize(val, depth + 1)
    end
  end
  return "{ " .. table.concat(parts, ", ") .. " }"
end

serpent = {
  line = function(v) return _serialize(v, 0) end,
  block = function(v) return _serialize(v, 0) end,
  dump = function(v) return _serialize(v, 0) end,
}

local style_mt = {
  __tostring = function(self) return self.name or "" end,
  __metatable = "LuaStyle",
}

local element_mt
local function _wrap(id)
  if id == nil then return nil end
  local existing = _cache[id]
  if existing then return existing end
  local obj = { __fui_id = id }
  setmetatable(obj, element_mt)
  _cache[id] = obj
  return obj
end

local function _unwrap_id(v)
  if type(v) == "table" then return rawget(v, "__fui_id") end
  return nil
end

element_mt = {
  __metatable = "LuaGuiElement",
  __eq = function(a, b)
    return rawget(a, "__fui_id") == rawget(b, "__fui_id")
  end,
  __tostring = function(self)
    local id = rawget(self, "__fui_id")
    local name = _get(id, "name")
    local etype = _get(id, "type")
    return "LuaGuiElement(" .. tostring(etype) .. (name and name ~= "" and (":" .. name) or "") .. ")"
  end,
  __index = function(self, key)
    local id = rawget(self, "__fui_id")
    if key == "valid" then
      return _get(id, "valid")
    elseif key == "add" then
      return function(a, b)
        local spec = (a == self) and b or a
        local child_id = _add(id, spec)
        return _wrap(child_id)
      end
    elseif key == "add_tab" then
      return function(a, b, c)
        local tab, content
        if a == self then tab, content = b, c else tab, content = a, b end
        _add_tab(id, _unwrap_id(tab), _unwrap_id(content))
      end
    elseif key == "clear" then
      return function()
        _clear(id)
      end
    elseif key == "destroy" then
      return function()
        _destroy(id)
      end
    elseif key == "get_slider_minimum" then
      return function() return _get(id, "minimum_value") end
    elseif key == "get_slider_maximum" then
      return function() return _get(id, "maximum_value") end
    elseif key == "set_slider_minimum_maximum" then
      return function(a, b, c)
        local mn, mx
        if a == self then mn, mx = b, c else mn, mx = a, b end
        _set(id, "minimum_value", mn)
        _set(id, "maximum_value", mx)
      end
    elseif key == "set_slider_value_step" then
      return function(a, b)
        local step = (a == self) and b or a
        _set(id, "value_step", step)
      end
    elseif key == "add_item" then
      return function(a, b, c)
        local item, idx
        if a == self then item, idx = b, c else item, idx = a, b end
        _item_op(id, "add", item, idx)
      end
    elseif key == "remove_item" then
      return function(a, b)
        local idx = (a == self) and b or a
        _item_op(id, "remove", nil, idx)
      end
    elseif key == "clear_items" then
      return function()
        _item_op(id, "clear", nil, nil)
      end
    elseif key == "get_item" then
      return function(a, b)
        local idx = (a == self) and b or a
        return _item_op(id, "get", nil, idx)
      end
    elseif key == "set_item" then
      return function(a, b, c)
        local idx, item
        if a == self then idx, item = b, c else idx, item = a, b end
        _item_op(id, "set", item, idx)
      end
    elseif key == "parent" then
      local pid = _get(id, "parent_id")
      return _wrap(pid)
    elseif key == "children" then
      local ids = _get(id, "children_ids")
      local res = {}
      if ids then
        for i = 1, #ids do res[i] = _wrap(ids[i]) end
      end
      return res
    elseif key == "children_names" then
      return _get(id, "children_names")
    elseif key == "style" then
      local sname = _get(id, "style_name")
      return setmetatable({ name = sname }, style_mt)
    end

    local val = _get(id, key)
    if val ~= nil then return val end
    local cid = _find_child(id, key)
    if cid ~= nil then return _wrap(cid) end
    return nil
  end,
  __newindex = function(self, key, val)
    local id = rawget(self, "__fui_id")
    _set(id, key, val)
  end,
}

defines = {
  events = {
    on_gui_click = 1,
    on_gui_checked_state_changed = 2,
    on_gui_selection_state_changed = 3,
    on_gui_selected_tab_changed = 4,
    on_gui_text_changed = 5,
    on_gui_confirmed = 6,
    on_gui_value_changed = 7,
    on_gui_elem_changed = 8,
    on_gui_closed = 9,
  },
  mouse_button_type = {
    none = 1,
    left = 2,
    right = 4,
    middle = 8,
  },
}

storage = {}
global = storage

local _root = _wrap(0)

local function _print(...)
  local n = select("#", ...)
  local parts = {}
  for i = 1, n do
    local v = select(i, ...)
    parts[i] = type(v) == "table" and _serialize(v, 0) or tostring(v)
  end
  _log("print", table.concat(parts, "\t"))
end

print = _print
log = function(msg)
  _log("info", type(msg) == "table" and _serialize(msg, 0) or tostring(msg))
end

game = {
  tick = 0,
  print = function(msg) _print(msg) end,
  players = {
    [1] = {
      index = 1,
      name = "player",
      print = function(a, b)
        local msg = (type(a) == "table" and b ~= nil) and b or a
        _print(msg)
      end,
      gui = {
        screen = _root,
        center = _root,
        left = _root,
        top = _root,
      },
    },
  },
}

script = {
  on_event = function(event_id, handler)
    if type(event_id) == "table" then
      for _, id in pairs(event_id) do
        _handlers[id] = handler
      end
    else
      _handlers[event_id] = handler
    end
  end,
  get_event_handler = function(event_id)
    return _handlers[event_id]
  end,
}

local function _run_guarded(code, chunk_name)
  local fn, err = _raw_load(code, chunk_name or "sandbox.lua", "t", _G)
  if not fn then error(err, 0) end
  return _with_guard(fn)
end

local function _load_ui(control_lua, fn_name)
  local mod = _run_guarded(control_lua, "control.lua")
  _loaded["ui"] = mod
  local builder = mod[fn_name]
  if type(builder) ~= "function" then
    error("Builder function M." .. tostring(fn_name) .. " not found in control.lua", 0)
  end
  ui = _with_guard(function() return builder(game.players[1].gui.screen) end)
  refs = ui.refs
  return nil
end

local function _dispatch(event_id, node_id, extra)
  local handler = _handlers[event_id]
  if not handler then return false end
  game.tick = game.tick + 1
  local ev = {
    name = event_id,
    tick = game.tick,
    player_index = 1,
    element = _wrap(node_id),
  }
  if type(extra) == "table" then
    for k, v in pairs(extra) do ev[k] = v end
  end
  _with_guard(function() handler(ev) end)
  return true
end

local function _count_handlers()
  local count = 0
  for _ in pairs(_handlers) do count = count + 1 end
  return count
end

return {
  load_ui = _load_ui,
  run_guarded = _run_guarded,
  dispatch = _dispatch,
  count_handlers = _count_handlers,
}
`;

/**
 * Sandboxed Lua 5.4 WASM runtime executing generated Factorio control.lua + user event handlers
 * against an in-memory LuaGuiElement tree compatible with renderPreviewHtml.
 */
export class FactorioLuaSandbox {
  private engine: LuaEngine | null = null;
  private entrypoints: SandboxLuaEntrypoints | null = null;
  private engineSeq = 0;
  private nodes = new Map<number, RuntimeNode>();
  private root: RuntimeNode;
  private nextId = 1;
  private liveNodeCount = 1;
  private styles: CustomStyleDef[] = [];
  private logs: SandboxLogEntry[] = [];
  private mutated = false;

  constructor() {
    this.root = this.makeRoot();
    this.nodes.set(0, this.root);
  }

  private makeRoot(): RuntimeNode {
    return {
      id: 0,
      parent: null,
      valid: true,
      node: { type: 'flow', direction: 'vertical', children: [], line: 0 },
      children: [],
    };
  }

  private resetTree() {
    this.nodes.clear();
    this.nextId = 1;
    this.liveNodeCount = 1;
    this.root = this.makeRoot();
    this.nodes.set(0, this.root);
  }

  private requireValidNode(id: number): RuntimeNode {
    const rt = this.nodes.get(id);
    if (!rt || !rt.valid) {
      throw new Error('LuaGuiElement API call when LuaGuiElement was invalid.');
    }
    return rt;
  }

  private markSubtreeInvalid(rt: RuntimeNode) {
    if (rt.valid) {
      rt.valid = false;
      this.liveNodeCount = Math.max(0, this.liveNodeCount - 1);
    }
    if (rt.id !== 0) {
      this.nodes.delete(rt.id);
    }
    for (const c of rt.children) this.markSubtreeInvalid(c);
    rt.children = [];
    rt.node.children = [];
  }

  private addChild(parentId: number, rawSpec: unknown): number {
    const parent = this.requireValidNode(parentId);
    if (this.liveNodeCount >= MAX_LIVE_NODES) {
      throw new Error(`GUI element limit exceeded (max ${MAX_LIVE_NODES} elements).`);
    }
    const spec = toPlainObject(rawSpec);
    const rawType = typeof spec.type === 'string' ? spec.type : '';
    if (!VALID_ELEMENT_TYPES.has(rawType)) {
      throw new Error(`Unsupported LuaGuiElement type "${rawType}".`);
    }
    const type = rawType as ElementType;
    const node: ElementNode = {
      type,
      children: [],
      line: 0,
    };

    if (typeof spec.name === 'string' && spec.name) node.name = clampString(spec.name);
    if (typeof spec.style === 'string' && spec.style) node.style = clampString(spec.style);
    if (spec.direction === 'horizontal' || spec.direction === 'vertical') node.direction = spec.direction;
    if (spec.caption !== undefined) node.caption = formatFactorioString(spec.caption);
    if (spec.tooltip !== undefined) node.tooltip = formatFactorioString(spec.tooltip);
    if (typeof spec.sprite === 'string') node.sprite = clampString(spec.sprite);
    if (typeof spec.hovered_sprite === 'string') node.hoveredSprite = clampString(spec.hovered_sprite);
    if (typeof spec.clicked_sprite === 'string') node.clickedSprite = clampString(spec.clicked_sprite);
    if (typeof spec.number === 'number' && Number.isFinite(spec.number)) node.number = spec.number;
    if (typeof spec.column_count === 'number' && Number.isFinite(spec.column_count)) {
      node.columnCount = Math.max(1, Math.min(64, Math.round(spec.column_count)));
    }
    if (typeof spec.value === 'number' && Number.isFinite(spec.value)) node.value = spec.value;
    if (typeof spec.text === 'string') node.text = clampString(spec.text);
    if (typeof spec.state === 'boolean') node.state = spec.state;
    if (spec.items !== undefined) node.items = toStringArray(spec.items);
    if (typeof spec.selected_index === 'number' && Number.isFinite(spec.selected_index)) {
      node.selectedIndex = Math.max(1, Math.round(spec.selected_index));
    }
    if (typeof spec.minimum_value === 'number' && Number.isFinite(spec.minimum_value)) {
      node.minimumValue = spec.minimum_value;
    }
    if (typeof spec.maximum_value === 'number' && Number.isFinite(spec.maximum_value)) {
      node.maximumValue = spec.maximum_value;
    }
    if (typeof spec.value_step === 'number' && Number.isFinite(spec.value_step)) {
      node.valueStep = spec.value_step;
    }
    if (spec.tags && typeof spec.tags === 'object') {
      node.tags = toPlainObject(spec.tags);
    }
    if (typeof spec.enabled === 'boolean') node.enabled = spec.enabled;
    if (typeof spec.visible === 'boolean') node.visible = spec.visible;
    if (typeof spec.ignored_by_interaction === 'boolean') node.ignoredByInteraction = spec.ignored_by_interaction;

    const id = this.nextId++;
    const child: RuntimeNode = { id, parent, valid: true, node, children: [] };
    this.nodes.set(id, child);
    this.liveNodeCount++;
    parent.children.push(child);
    parent.node.children.push(node);
    this.mutated = true;
    return id;
  }

  private addTab(paneId: number, tabId: number, contentId: number) {
    const pane = this.requireValidNode(paneId);
    const tab = this.requireValidNode(tabId);
    const content = this.requireValidNode(contentId);
    if (pane.node.type !== 'tabbed-pane') {
      throw new Error(`add_tab can only be called on a tabbed-pane (got ${pane.node.type}).`);
    }
    if (content.parent) {
      const idx = content.parent.children.indexOf(content);
      if (idx !== -1) {
        content.parent.children.splice(idx, 1);
        content.parent.node.children.splice(idx, 1);
      }
    }
    content.parent = tab;
    tab.children.push(content);
    tab.node.children.push(content.node);
    this.mutated = true;
  }

  private clearNode(nodeId: number) {
    const rt = this.requireValidNode(nodeId);
    for (const c of rt.children) this.markSubtreeInvalid(c);
    rt.children = [];
    rt.node.children = [];
    this.mutated = true;
  }

  private destroyNode(nodeId: number) {
    if (nodeId === 0) {
      this.clearNode(0);
      return;
    }
    const rt = this.nodes.get(nodeId);
    if (!rt || !rt.valid) return;
    if (rt.parent) {
      const idx = rt.parent.children.indexOf(rt);
      if (idx !== -1) {
        rt.parent.children.splice(idx, 1);
        rt.parent.node.children.splice(idx, 1);
      }
    }
    this.markSubtreeInvalid(rt);
    this.mutated = true;
  }

  private getProp(nodeId: number, key: string): unknown {
    const rt = this.nodes.get(nodeId);
    if (key === 'valid') return Boolean(rt && rt.valid);
    const validRt = this.requireValidNode(nodeId);
    const n = validRt.node;

    switch (key) {
      case 'index':
        return validRt.id;
      case 'type':
        return n.type;
      case 'name':
        return n.name ?? '';
      case 'direction':
        return n.direction ?? 'horizontal';
      case 'caption':
        return n.caption ?? '';
      case 'tooltip':
        return n.tooltip ?? '';
      case 'sprite':
        return n.sprite ?? '';
      case 'hovered_sprite':
        return n.hoveredSprite ?? '';
      case 'clicked_sprite':
        return n.clickedSprite ?? '';
      case 'number':
        return n.number;
      case 'column_count':
        return n.columnCount ?? 1;
      case 'value':
      case 'slider_value':
        return n.value ?? (n.type === 'slider' ? (n.minimumValue ?? 0) : 0);
      case 'minimum_value':
        return n.minimumValue ?? 0;
      case 'maximum_value':
        return n.maximumValue ?? 100;
      case 'value_step':
        return n.valueStep ?? 1;
      case 'text':
        return n.text ?? '';
      case 'state':
        return Boolean(n.state);
      case 'items':
        return [...(n.items ?? [])];
      case 'selected_index':
      case 'selected_tab_index':
        return n.selectedIndex ?? 1;
      case 'enabled':
        return n.enabled !== false;
      case 'visible':
        return n.visible !== false;
      case 'ignored_by_interaction':
        return Boolean(n.ignoredByInteraction);
      case 'tags':
        return toPlainObject(n.tags);
      case 'style_name':
        return n.style ?? defaultStyleForElement(n);
      case 'parent_id':
        return validRt.parent ? validRt.parent.id : undefined;
      case 'children_ids':
        return validRt.children.map((c) => c.id);
      case 'children_names':
        return validRt.children.map((c) => c.node.name ?? '');
      default:
        return undefined;
    }
  }

  private findChildByName(nodeId: number, name: string): number | undefined {
    const validRt = this.requireValidNode(nodeId);
    const namedChild = validRt.children.find((c) => c.node.name === name);
    return namedChild ? namedChild.id : undefined;
  }

  private setProp(nodeId: number, key: string, value: unknown) {
    const rt = this.requireValidNode(nodeId);
    const n = rt.node;
    this.mutated = true;

    switch (key) {
      case 'caption':
        n.caption = value === null || value === undefined ? '' : formatFactorioString(value);
        break;
      case 'tooltip':
        n.tooltip = value === null || value === undefined ? undefined : formatFactorioString(value);
        break;
      case 'text':
        n.text = value === null || value === undefined ? '' : formatFactorioString(value);
        break;
      case 'sprite':
        n.sprite = value === null || value === undefined ? undefined : clampString(String(value));
        break;
      case 'hovered_sprite':
        n.hoveredSprite = value === null || value === undefined ? undefined : clampString(String(value));
        break;
      case 'clicked_sprite':
        n.clickedSprite = value === null || value === undefined ? undefined : clampString(String(value));
        break;
      case 'number':
        n.number = value === null || value === undefined ? undefined : Number(value);
        break;
      case 'value':
      case 'slider_value': {
        const num = Number(value);
        if (Number.isFinite(num)) {
          if (n.type === 'progressbar') {
            n.value = Math.max(0, Math.min(1, num));
          } else if (n.type === 'slider') {
            const min = n.minimumValue ?? 0;
            const max = n.maximumValue ?? 100;
            n.value = Math.max(min, Math.min(max, num));
          } else {
            n.value = num;
          }
        }
        break;
      }
      case 'minimum_value':
        if (Number.isFinite(Number(value))) n.minimumValue = Number(value);
        break;
      case 'maximum_value':
        if (Number.isFinite(Number(value))) n.maximumValue = Number(value);
        break;
      case 'value_step':
        if (Number.isFinite(Number(value))) n.valueStep = Number(value);
        break;
      case 'state':
        n.state = Boolean(value);
        break;
      case 'selected_index':
      case 'selected_tab_index': {
        const idx = Math.max(1, Math.round(Number(value)));
        if (Number.isFinite(idx)) n.selectedIndex = idx;
        break;
      }
      case 'items':
        n.items = toStringArray(value);
        break;
      case 'enabled':
        n.enabled = Boolean(value);
        break;
      case 'visible':
        n.visible = Boolean(value);
        break;
      case 'ignored_by_interaction':
        n.ignoredByInteraction = Boolean(value);
        break;
      case 'style':
        if (typeof value === 'string' && value) n.style = clampString(value);
        else if (value && typeof value === 'object' && typeof (value as { name?: unknown }).name === 'string') {
          n.style = clampString((value as { name: string }).name);
        }
        break;
      case 'tags':
        n.tags = toPlainObject(value);
        break;
      case 'name':
        n.name = value ? clampString(String(value)) : undefined;
        break;
      default:
        throw new Error(`Unsupported or read-only LuaGuiElement property "${key}".`);
    }
  }

  private itemOp(nodeId: number, op: string, item: unknown, index: unknown): unknown {
    const rt = this.requireValidNode(nodeId);
    const items = rt.node.items ?? (rt.node.items = []);
    if (op === 'add') {
      if (items.length >= MAX_DROPDOWN_ITEMS) {
        throw new Error(`Dropdown item limit exceeded (max ${MAX_DROPDOWN_ITEMS}).`);
      }
      const str = formatFactorioString(item);
      if (typeof index === 'number' && Number.isFinite(index)) {
        items.splice(Math.max(0, Math.round(index) - 1), 0, str);
      } else {
        items.push(str);
      }
      this.mutated = true;
      return undefined;
    }
    if (op === 'remove') {
      const idx = Math.round(Number(index)) - 1;
      if (idx >= 0 && idx < items.length) {
        items.splice(idx, 1);
        this.mutated = true;
      }
      return undefined;
    }
    if (op === 'clear') {
      rt.node.items = [];
      rt.node.selectedIndex = 1;
      this.mutated = true;
      return undefined;
    }
    if (op === 'get') {
      const idx = Math.round(Number(index)) - 1;
      return idx >= 0 && idx < items.length ? items[idx]! : '';
    }
    if (op === 'set') {
      const idx = Math.round(Number(index)) - 1;
      if (idx >= 0 && idx < items.length) {
        items[idx] = formatFactorioString(item);
        this.mutated = true;
      }
      return undefined;
    }
    return undefined;
  }

  private pushLog(level: SandboxLogEntry['level'], message: string) {
    this.logs.push({ level, message: clampString(message) });
    if (this.logs.length > 200) this.logs.shift();
  }

  private async createFreshEngine(): Promise<SandboxLuaEntrypoints | null> {
    const seq = ++this.engineSeq;
    this.engine?.global.close();
    this.engine = null;
    this.entrypoints = null;
    const factory = await getLuaFactory();
    if (seq !== this.engineSeq) return null;
    const engine = await factory.createEngine();
    if (seq !== this.engineSeq) {
      engine.global.close();
      return null;
    }
    engine.global.set('__fui_add', (parentId: number, spec: unknown) => this.addChild(parentId, spec));
    engine.global.set('__fui_add_tab', (paneId: number, tabId: number, contentId: number) =>
      this.addTab(paneId, tabId, contentId),
    );
    engine.global.set('__fui_clear', (nodeId: number) => this.clearNode(nodeId));
    engine.global.set('__fui_destroy', (nodeId: number) => this.destroyNode(nodeId));
    engine.global.set('__fui_get', (nodeId: number, key: string) => this.getProp(nodeId, key));
    engine.global.set('__fui_find_child', (nodeId: number, key: string) => this.findChildByName(nodeId, key));
    engine.global.set('__fui_set', (nodeId: number, key: string, val: unknown) => this.setProp(nodeId, key, val));
    engine.global.set('__fui_item_op', (nodeId: number, op: string, item: unknown, index: unknown) =>
      this.itemOp(nodeId, op, item, index),
    );
    engine.global.set('__fui_log', (level: string, msg: string) => {
      const safeLevel = level === 'error' || level === 'event' || level === 'print' ? level : 'info';
      this.pushLog(safeLevel, String(msg));
    });
    const entrypoints = (await engine.doString(LUA_BOOTSTRAP)) as SandboxLuaEntrypoints;
    if (seq !== this.engineSeq) {
      engine.global.close();
      return null;
    }
    this.engine = engine;
    this.entrypoints = entrypoints;
    return entrypoints;
  }

  /**
   * Builds the live UI tree by running the generated control.lua builder in Lua 5.4,
   * then executes the user's controller Lua script (which registers script.on_event handlers).
   */
  async load(opts: {
    controlLua: string;
    fnName: string;
    styles: CustomStyleDef[];
    controllerLua: string;
  }): Promise<SandboxBuildResult> {
    this.resetTree();
    this.styles = opts.styles;
    this.logs = [];
    this.mutated = false;

    try {
      const ep = await this.createFreshEngine();
      if (!ep) {
        return { ok: false, error: 'Superseded by a newer Lua reload', handlerCount: 0, logs: [...this.logs] };
      }
      const safeFn = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(opts.fnName) ? opts.fnName : 'build';
      ep.load_ui(opts.controlLua, safeFn);

      if (opts.controllerLua.trim()) {
        ep.run_guarded(opts.controllerLua, 'test.lua');
      }

      const handlerCount = Number(ep.count_handlers() ?? 0);
      return { ok: true, error: null, handlerCount, logs: [...this.logs] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.pushLog('error', message);
      return { ok: false, error: message, handlerCount: 0, logs: [...this.logs] };
    }
  }

  findNodeByPath(nodePath: string): RuntimeNode | null {
    if (!nodePath) return null;
    const parts = nodePath.split('.').map(Number);
    let cur: RuntimeNode = this.root;
    for (const idx of parts) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.children.length) return null;
      cur = cur.children[idx]!;
    }
    return cur.valid ? cur : null;
  }

  getDocument(): { styles: CustomStyleDef[]; roots: ElementNode[]; diagnostics: [] } {
    return {
      styles: this.styles,
      roots: this.root.children.map((c) => c.node),
      diagnostics: [],
    };
  }

  getLogs(): SandboxLogEntry[] {
    return [...this.logs];
  }

  clearLogs() {
    this.logs = [];
  }

  /**
   * Synchronizes a DOM widget interaction into the RuntimeNode tree, then dispatches
   * the matching Factorio defines.events.on_gui_* event into Lua.
   */
  dispatchEvent(
    eventName: GuiEventName,
    nodePath: string,
    payload: {
      state?: boolean;
      text?: string;
      value?: number;
      selectedIndex?: number;
      button?: number;
      alt?: boolean;
      control?: boolean;
      shift?: boolean;
    } = {},
  ): SandboxEventResult {
    const target = this.findNodeByPath(nodePath);
    if (!target || !this.entrypoints) {
      return { ok: true, mutated: false, error: null, logs: [...this.logs] };
    }

    this.mutated = false;

    if (eventName === 'on_gui_checked_state_changed' && payload.state !== undefined) {
      if (target.node.type === 'radiobutton' && target.parent && payload.state) {
        for (const sib of target.parent.children) {
          if (sib.node.type === 'radiobutton') sib.node.state = sib === target;
        }
      } else {
        target.node.state = payload.state;
      }
    } else if (eventName === 'on_gui_selection_state_changed' && payload.selectedIndex !== undefined) {
      target.node.selectedIndex = payload.selectedIndex;
    } else if (eventName === 'on_gui_selected_tab_changed' && payload.selectedIndex !== undefined) {
      target.node.selectedIndex = payload.selectedIndex;
    } else if (eventName === 'on_gui_text_changed' && payload.text !== undefined) {
      target.node.text = clampString(payload.text);
    } else if (eventName === 'on_gui_value_changed' && payload.value !== undefined) {
      target.node.value = payload.value;
    }

    const extra: Record<string, unknown> = {};
    if (eventName === 'on_gui_click') {
      extra.button = payload.button ?? 2;
      extra.alt = Boolean(payload.alt);
      extra.control = Boolean(payload.control);
      extra.shift = Boolean(payload.shift);
    } else if (eventName === 'on_gui_text_changed') {
      extra.text = target.node.text ?? '';
    }

    const label = target.node.name || target.node.type;
    const prevLogLen = this.logs.length;
    try {
      const handled = this.entrypoints.dispatch(GUI_EVENT_IDS[eventName], target.id, extra);
      if (handled) {
        this.logs.splice(prevLogLen, 0, { level: 'event', message: `${eventName} -> ${label}` });
      }
      return { ok: true, mutated: this.mutated, error: null, logs: [...this.logs] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.pushLog('error', `${eventName} (${label}): ${message}`);
      return { ok: false, mutated: this.mutated, error: message, logs: [...this.logs] };
    }
  }

  dispose() {
    this.engineSeq++;
    this.engine?.global.close();
    this.engine = null;
    this.entrypoints = null;
  }
}
