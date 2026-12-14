// Built-in starter prototypes and optional Lua controller scripts for in-browser state testing.

export interface SampleBlueprint {
  id: string;
  label: string;
  source: string;
  testLua: string;
}

export const DEFAULT_TEST_LUA = `-- Test Factorio GUI state changes right in the browser.
-- Globals available: refs, ui, storage, defines.events, script.on_event, game, print
script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  print("Clicked:", el.name ~= "" and el.name or el.type, el.tags)
end)
`;

export const SAMPLES: SampleBlueprint[] = [
  {
    id: 'trade-offer',
    label: 'Market Offer',
    source: `<fui-style name="offer_card" type="frame_style" parent="inside_shallow_frame" padding="10" />
<fui-style name="offer_row" type="horizontal_flow_style" parent="horizontal_flow" horizontal_spacing="10" vertical_align="center" />

<fui-frame name="market_window" direction="vertical" caption="Orbital Trade Offer">
  <fui-frame direction="vertical" style="offer_card">
    <fui-flow direction="horizontal" style="offer_row">
      <fui-sprite-button name="offer_icon" sprite="item/electronic-circuit" number="200" tooltip="Electronic circuits" />
      <fui-flow direction="vertical">
        <fui-label name="offer_title" caption="Circuit Shipment" />
        <fui-progressbar name="stock_bar" value="0.72" />
      </fui-flow>
      <fui-button name="accept_btn" style="confirm_button" tags='{"action":"accept"}'>Accept</fui-button>
    </fui-flow>
    <fui-line direction="horizontal" />
    <fui-table name="cost_grid" column-count="3">
      <fui-label name="reward_label">Reward:</fui-label>
      <fui-sprite-button name="reward_icon" sprite="item/copper-plate" number="400" />
      <fui-button name="decline_btn" style="red_button" caption="Decline" />
    </fui-table>
  </fui-frame>
</fui-frame>`,
    testLua: `-- Click Accept, the circuit slot, or Decline to watch Factorio Lua mutate the UI.
storage.accepted = 0

script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  if el.tags and el.tags.action == "accept" then
    storage.accepted = storage.accepted + 1
    refs.stock_bar.value = math.min(1, refs.stock_bar.value + 0.14)
    refs.offer_icon.number = math.max(0, (refs.offer_icon.number or 0) - 50)
    refs.reward_icon.number = (refs.reward_icon.number or 0) + 100
    refs.offer_title.caption = "Circuit Shipment (" .. storage.accepted .. "x accepted)"
    if refs.stock_bar.value >= 1 then
      refs.accept_btn.caption = "Fulfilled"
      refs.accept_btn.enabled = false
      game.print("Contract fulfilled!")
    else
      game.print("Accepted shipment #" .. storage.accepted)
    end
  elseif el.name == "decline_btn" then
    storage.accepted = 0
    refs.stock_bar.value = 0.72
    refs.offer_icon.number = 200
    refs.reward_icon.number = 400
    refs.offer_title.caption = "Circuit Shipment"
    refs.accept_btn.caption = "Accept"
    refs.accept_btn.enabled = true
    game.print("Reset offer state")
  elseif el.name == "offer_icon" then
    refs.offer_icon.number = (refs.offer_icon.number or 0) + 25
    game.print("Added +25 circuits to batch")
  end
end)
`,
  },
  {
    id: 'production-monitor',
    label: 'Production Monitor',
    source: `<fui-style name="stat_panel" type="frame_style" parent="inside_deep_frame" padding="8" minimal_width="320" />
<fui-style name="stat_flow" type="vertical_flow_style" parent="vertical_flow" vertical_spacing="8" />
<fui-style name="stat_grid" type="table_style" parent="table" horizontal_spacing="8" vertical_align="center" />

<fui-frame name="monitor_root" direction="vertical" caption="Outpost Monitor">
  <fui-tabbed-pane name="main_tabs" selected-index="1">
    <fui-tab name="power_tab" caption="Power">
      <fui-frame direction="vertical" style="stat_panel">
        <fui-flow direction="vertical" style="stat_flow">
          <fui-label name="charge_label">Accumulator charge: 84%</fui-label>
          <fui-progressbar name="power_bar" value="0.84" />
          <fui-checkbox name="alerts_chk" state="true">Enable low-power alarm</fui-checkbox>
          <fui-drop-down name="priority_dd" items='["High", "Normal", "Low"]' selected-index="1" />
        </fui-flow>
      </fui-frame>
    </fui-tab>
    <fui-tab name="alerts_tab" caption="Logistics">
      <fui-frame direction="vertical" style="stat_panel">
        <fui-flow direction="vertical" style="stat_flow">
          <fui-table name="alert_grid" style="stat_grid" column-count="2">
            <fui-sprite-button name="iron_slot" sprite="item/iron-plate" number="1200" />
            <fui-textfield name="target_input" text="1500" />
          </fui-table>
          <fui-slider name="threshold_slider" minimum-value="0" maximum-value="100" value="65" />
        </fui-flow>
      </fui-frame>
    </fui-tab>
  </fui-tabbed-pane>
</fui-frame>`,
    testLua: `-- Toggle the checkbox, change priority dropdown, switch tabs, or drag the slider.
local charge_by_priority = { 0.92, 0.64, 0.28 }

script.on_event(defines.events.on_gui_checked_state_changed, function(event)
  if event.element.name == "alerts_chk" then
    refs.priority_dd.enabled = event.element.state
    game.print("Low-power alarm: " .. (event.element.state and "ON" or "OFF"))
  end
end)

script.on_event(defines.events.on_gui_selection_state_changed, function(event)
  if event.element.name == "priority_dd" then
    local val = charge_by_priority[event.element.selected_index] or 0.5
    refs.power_bar.value = val
    refs.charge_label.caption = "Accumulator charge: " .. math.floor(val * 100) .. "%"
    game.print("Priority set to " .. event.element.get_item(event.element.selected_index))
  end
end)

script.on_event(defines.events.on_gui_value_changed, function(event)
  if event.element.name == "threshold_slider" then
    local target = math.floor(event.element.slider_value * 25)
    refs.target_input.text = tostring(target)
    refs.iron_slot.number = target
  end
end)

script.on_event(defines.events.on_gui_text_changed, function(event)
  if event.element.name == "target_input" then
    local num = tonumber(event.text)
    if num then
      refs.iron_slot.number = num
      refs.threshold_slider.slider_value = math.max(0, math.min(100, math.floor(num / 25)))
    end
  end
end)
`,
  },
  {
    id: 'space-platform-logistics',
    label: 'Space Platform Hub',
    source: `<fui-style name="hub_card" type="frame_style" parent="inside_shallow_frame" padding="10" minimal_width="460" />
<fui-style name="hub_inner_deep" type="frame_style" parent="inside_deep_frame" padding="8" top_margin="6" />
<fui-style name="hub_row" type="horizontal_flow_style" parent="horizontal_flow" horizontal_spacing="8" vertical_align="center" />
<fui-style name="hub_vflow" type="vertical_flow_style" parent="vertical_flow" vertical_spacing="8" />
<fui-style name="hub_table" type="table_style" parent="table" horizontal_spacing="10" vertical_spacing="6" />
<fui-style name="hub_footer" type="horizontal_flow_style" parent="horizontal_flow" horizontal_spacing="8" vertical_align="center" />
<fui-style name="hub_drag_space" type="empty_widget_style" parent="draggable_space" horizontally_stretchable="on" vertically_stretchable="on" height="32" />
<fui-style name="hub_accent_label" type="label_style" parent="heading_2_label" font_color="255, 224, 150" />
<fui-style name="hub_pin_btn" type="button_style" parent="button" minimal_width="76" height="28" left_padding="10" right_padding="10" />
<fui-style name="hub_pin_btn_active" type="button_style" parent="confirm_button" minimal_width="76" height="28" left_padding="10" right_padding="10" />

<fui-frame name="platform_window" direction="vertical" caption="Space Platform Logistics Hub">
  <fui-frame name="route_banner" direction="horizontal" style="subheader_frame">
    <fui-flow direction="horizontal" style="hub_row">
      <fui-sprite sprite="space-location/nauvis" tooltip="Origin: Nauvis" />
      <fui-label name="route_label" style="hub_accent_label">Nauvis Orbit to Vulcanus Orbit</fui-label>
      <fui-sprite name="dest_icon" sprite="space-location/vulcanus" tooltip="Destination: Vulcanus" />
      <fui-empty-widget />
      <fui-sprite name="status_icon" sprite="utility/check_mark_green" tooltip="Thrusters ready" />
      <fui-label name="status_label" style="caption_label">Ready</fui-label>
    </fui-flow>
  </fui-frame>

  <fui-tabbed-pane name="hub_tabs" selected-index="1">
    <fui-tab name="requests_tab" caption="Orbital Requests">
      <fui-frame direction="vertical" style="hub_card">
        <fui-label style="heading_2_label">Active Cargo Manifest</fui-label>
        <fui-frame direction="vertical" style="hub_inner_deep">
          <fui-table name="request_table" style="hub_table" column-count="4">
            <fui-sprite-button name="req_circuits" sprite="item/electronic-circuit" number="400" tooltip="Electronic circuit" />
            <fui-label>Electronic circuit</fui-label>
            <fui-progressbar name="bar_circuits" value="0.92" />
            <fui-button name="ping_circuits" style="hub_pin_btn" tags='{"item":"electronic-circuit"}'>Pin</fui-button>

            <fui-sprite-button name="req_lds" sprite="item/low-density-structure" number="150" tooltip="Low density structure" />
            <fui-label>Low density structure</fui-label>
            <fui-progressbar name="bar_lds" value="0.74" />
            <fui-button name="ping_lds" style="hub_pin_btn" tags='{"item":"low-density-structure"}'>Pin</fui-button>

            <fui-sprite-button name="req_steel" sprite="item/steel-plate" number="300" tooltip="Steel plate" />
            <fui-label>Steel plate</fui-label>
            <fui-progressbar name="bar_steel" value="1.0" />
            <fui-button name="ping_steel" style="hub_pin_btn" tags='{"item":"steel-plate"}'>Pin</fui-button>
          </fui-table>
        </fui-frame>
      </fui-frame>
    </fui-tab>
    <fui-tab name="settings_tab" caption="Route Settings">
      <fui-frame direction="vertical" style="hub_card">
        <fui-flow direction="vertical" style="hub_vflow">
          <fui-label style="heading_2_label">Flight Parameters</fui-label>
          <fui-table name="settings_table" style="hub_table" column-count="2">
            <fui-label>Target planet:</fui-label>
            <fui-drop-down name="target_planet" items='["Vulcanus", "Fulgora", "Gleba", "Nauvis"]' selected-index="1" />
            <fui-label>Min payload (stacks):</fui-label>
            <fui-textfield name="min_payload" text="12" />
            <fui-label>Thruster throttle (%):</fui-label>
            <fui-slider name="throttle_slider" minimum-value="10" maximum-value="100" value="80" />
          </fui-table>
          <fui-checkbox name="auto_dispatch" state="true">Auto-dispatch when all requests filled</fui-checkbox>
        </fui-flow>
      </fui-frame>
    </fui-tab>
  </fui-tabbed-pane>

  <fui-line direction="horizontal" />
  <fui-flow name="footer_flow" direction="horizontal" style="hub_footer">
    <fui-button name="cancel_btn" style="red_back_button" tags='{"action":"close"}'>Close</fui-button>
    <fui-empty-widget style="hub_drag_space" />
    <fui-button name="dispatch_btn" style="confirm_button" tags='{"action":"dispatch"}'>Dispatch Platform</fui-button>
  </fui-flow>
</fui-frame>`,
    testLua: `-- Click Pin buttons, change Target planet in Route Settings, or click Dispatch Platform.
storage.pinned = {}
storage.dispatched = false

local planet_sprites = {
  Vulcanus = "space-location/vulcanus",
  Fulgora = "space-location/fulgora",
  Gleba = "space-location/gleba",
  Nauvis = "space-location/nauvis",
}

script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  if el.tags and el.tags.item then
    local item = el.tags.item
    storage.pinned[item] = not storage.pinned[item]
    local on = storage.pinned[item]
    el.caption = on and "Pinned" or "Pin"
    el.style = on and "hub_pin_btn_active" or "hub_pin_btn"
    game.print((on and "Pinned " or "Unpinned ") .. item)
  elseif el.tags and el.tags.action == "dispatch" then
    storage.dispatched = not storage.dispatched
    if storage.dispatched then
      refs.status_label.caption = "In Transit"
      refs.dispatch_btn.caption = "Abort Flight"
      refs.dispatch_btn.style = "red_button"
      game.print("Platform dispatched!")
    else
      refs.status_label.caption = "Ready"
      refs.dispatch_btn.caption = "Dispatch Platform"
      refs.dispatch_btn.style = "confirm_button"
      game.print("Flight aborted; holding in orbit")
    end
  elseif el.tags and el.tags.action == "close" then
    refs.status_label.caption = "Docked"
    game.print("Close requested (press Reset to rebuild)")
  end
end)

script.on_event(defines.events.on_gui_selection_state_changed, function(event)
  if event.element.name == "target_planet" then
    local planet = event.element.get_item(event.element.selected_index)
    refs.route_label.caption = "Nauvis Orbit to " .. planet .. " Orbit"
    if planet_sprites[planet] then
      refs.dest_icon.sprite = planet_sprites[planet]
    end
    game.print("Route destination changed to " .. planet)
  end
end)

script.on_event(defines.events.on_gui_value_changed, function(event)
  if event.element.name == "throttle_slider" then
    refs.min_payload.text = tostring(math.floor(event.element.slider_value / 5))
  end
end)
`,
  },
  {
    id: 'assembly-line-planner',
    label: 'Assembly Planner (Rich Lua)',
    source: `<fui-style name="plan_card" type="frame_style" parent="inside_shallow_frame" padding="10" minimal_width="480" />
<fui-style name="plan_deep" type="frame_style" parent="inside_deep_frame" padding="8" />
<fui-style name="plan_row" type="horizontal_flow_style" parent="horizontal_flow" horizontal_spacing="8" vertical_align="center" />
<fui-style name="plan_vflow" type="vertical_flow_style" parent="vertical_flow" vertical_spacing="8" />
<fui-style name="plan_grid" type="table_style" parent="table" horizontal_spacing="10" vertical_spacing="6" />
<fui-style name="plan_remove_btn" type="button_style" parent="red_button" minimal_width="76" height="28" left_padding="8" right_padding="8" />
<fui-style name="plan_spacer" type="empty_widget_style" parent="empty_widget" horizontally_stretchable="on" />
<fui-style name="plan_drag" type="empty_widget_style" parent="draggable_space" horizontally_stretchable="on" vertically_stretchable="on" height="28" />

<fui-frame name="planner_window" direction="vertical" caption="Assembly Line Planner">
  <fui-frame name="recipe_bar" direction="horizontal" style="subheader_frame">
    <fui-flow direction="horizontal" style="plan_row">
      <fui-sprite-button name="pick_green" style="yellow_slot_button" sprite="item/electronic-circuit" tooltip="Electronic circuit" tags='{"recipe":"electronic-circuit"}' />
      <fui-sprite-button name="pick_red" style="slot_button" sprite="item/advanced-circuit" tooltip="Advanced circuit" tags='{"recipe":"advanced-circuit"}' />
      <fui-sprite-button name="pick_blue" style="slot_button" sprite="item/processing-unit" tooltip="Processing unit" tags='{"recipe":"processing-unit"}' />
      <fui-sprite-button name="pick_lds" style="slot_button" sprite="item/low-density-structure" tooltip="Low density structure" tags='{"recipe":"low-density-structure"}' />
      <fui-empty-widget />
      <fui-sprite name="quality_icon" sprite="quality/normal" tooltip="Machine quality" />
      <fui-drop-down name="quality_dd" items='["Normal", "Uncommon", "Rare", "Epic", "Legendary"]' selected-index="1" />
    </fui-flow>
  </fui-frame>

  <fui-tabbed-pane name="planner_tabs" selected-index="1">
    <fui-tab name="planner_tab" caption="Planner">
      <fui-frame direction="vertical" style="plan_card">
        <fui-flow direction="vertical" style="plan_vflow">
          <fui-label name="recipe_heading" style="heading_2_label">Electronic circuit (60 / min)</fui-label>

          <fui-flow direction="horizontal" style="plan_row">
            <fui-label>Assembler:</fui-label>
            <fui-radiobutton name="tier_1" state="false" tags='{"tier":1}'>Tier 1 (0.5x)</fui-radiobutton>
            <fui-radiobutton name="tier_2" state="true" tags='{"tier":2}'>Tier 2 (0.75x)</fui-radiobutton>
            <fui-radiobutton name="tier_3" state="false" tags='{"tier":3}'>Tier 3 (1.25x)</fui-radiobutton>
          </fui-flow>

          <fui-flow direction="horizontal" style="plan_row">
            <fui-label>Target / min:</fui-label>
            <fui-slider name="rate_slider" minimum-value="10" maximum-value="300" value-step="5" value="60" />
            <fui-textfield name="rate_input" text="60" />
          </fui-flow>

          <fui-flow direction="horizontal" style="plan_row">
            <fui-sprite sprite="item/productivity-module-3" tooltip="Productivity module 3" />
            <fui-checkbox name="prod_chk" state="false">4x Productivity Module 3 (+40% output, -15% speed)</fui-checkbox>
          </fui-flow>

          <fui-label style="heading_2_label">Required Inputs (per minute)</fui-label>
          <fui-frame direction="vertical" style="plan_deep">
            <fui-table name="ingredient_table" style="plan_grid" column-count="3">
              <fui-label>Enable Test Lua to calculate live ingredients</fui-label>
            </fui-table>
          </fui-frame>

          <fui-frame direction="horizontal" style="subheader_frame">
            <fui-flow direction="horizontal" style="plan_row">
              <fui-sprite-button name="machine_badge" sprite="entity/assembling-machine-2" number="1" tooltip="Assemblers required" />
              <fui-flow direction="vertical">
                <fui-label name="machine_summary">1x Assembling machine 2 (Normal)</fui-label>
                <fui-progressbar name="belt_bar" value="0.07" tooltip="Fraction of a yellow belt (900/min)" />
              </fui-flow>
              <fui-empty-widget style="plan_spacer" />
              <fui-button name="add_queue_btn" style="confirm_button" tags='{"action":"add_queue"}'>Add to Queue</fui-button>
            </fui-flow>
          </fui-frame>
        </fui-flow>
      </fui-frame>
    </fui-tab>

    <fui-tab name="queue_tab" caption="Build Queue (0)">
      <fui-frame direction="vertical" style="plan_card">
        <fui-flow direction="vertical" style="plan_vflow">
          <fui-frame direction="vertical" style="plan_deep">
            <fui-flow name="queue_list" direction="vertical" style="plan_vflow">
              <fui-label name="queue_empty">No lines queued yet. Click Add to Queue in Planner.</fui-label>
            </fui-flow>
          </fui-frame>
          <fui-flow direction="horizontal" style="plan_row">
            <fui-label name="queue_total">Total machines queued: 0</fui-label>
            <fui-empty-widget style="plan_drag" />
            <fui-button name="clear_queue_btn" style="red_button" enabled="false" tags='{"action":"clear_queue"}'>Clear Queue</fui-button>
          </fui-flow>
        </fui-flow>
      </fui-frame>
    </fui-tab>
  </fui-tabbed-pane>
</fui-frame>`,
    testLua: `-- Interactive Factorio Assembly Line Planner running in Lua 5.4 WASM.
-- Try clicking recipe icons, changing quality/tier, dragging the rate slider,
-- toggling productivity modules, and adding/removing lines in Build Queue!

local RECIPES = {
  ["electronic-circuit"] = {
    label = "Electronic circuit",
    sprite = "item/electronic-circuit",
    btn = "pick_green",
    craft_time = 0.5,
    ingredients = {
      { name = "Iron plate", sprite = "item/iron-plate", amount = 1 },
      { name = "Copper cable", sprite = "item/copper-cable", amount = 3 },
    },
  },
  ["advanced-circuit"] = {
    label = "Advanced circuit",
    sprite = "item/advanced-circuit",
    btn = "pick_red",
    craft_time = 6.0,
    ingredients = {
      { name = "Electronic circuit", sprite = "item/electronic-circuit", amount = 2 },
      { name = "Plastic bar", sprite = "item/plastic-bar", amount = 2 },
      { name = "Copper cable", sprite = "item/copper-cable", amount = 4 },
    },
  },
  ["processing-unit"] = {
    label = "Processing unit",
    sprite = "item/processing-unit",
    btn = "pick_blue",
    craft_time = 10.0,
    ingredients = {
      { name = "Electronic circuit", sprite = "item/electronic-circuit", amount = 20 },
      { name = "Advanced circuit", sprite = "item/advanced-circuit", amount = 2 },
      { name = "Sulfuric acid", sprite = "fluid/sulfuric-acid", amount = 5 },
    },
  },
  ["low-density-structure"] = {
    label = "Low density structure",
    sprite = "item/low-density-structure",
    btn = "pick_lds",
    craft_time = 15.0,
    ingredients = {
      { name = "Copper plate", sprite = "item/copper-plate", amount = 20 },
      { name = "Steel plate", sprite = "item/steel-plate", amount = 2 },
      { name = "Plastic bar", sprite = "item/plastic-bar", amount = 5 },
    },
  },
}

local TIERS = {
  [1] = { name = "Assembling machine 1", sprite = "entity/assembling-machine-1", speed = 0.5 },
  [2] = { name = "Assembling machine 2", sprite = "entity/assembling-machine-2", speed = 0.75 },
  [3] = { name = "Assembling machine 3", sprite = "entity/assembling-machine-3", speed = 1.25 },
}

local QUALITIES = {
  [1] = { name = "Normal", sprite = "quality/normal", mult = 1.0 },
  [2] = { name = "Uncommon", sprite = "quality/uncommon", mult = 1.3 },
  [3] = { name = "Rare", sprite = "quality/rare", mult = 1.6 },
  [4] = { name = "Epic", sprite = "quality/epic", mult = 1.9 },
  [5] = { name = "Legendary", sprite = "quality/legendary", mult = 2.5 },
}

storage.recipe = "electronic-circuit"
storage.tier = 2
storage.quality = 1
storage.rate = 60
storage.prod = false
storage.next_id = 1
storage.queue = {}

local function compute_plan()
  local rec = RECIPES[storage.recipe]
  local tier = TIERS[storage.tier]
  local qual = QUALITIES[storage.quality]
  local prod_mult = storage.prod and 1.4 or 1.0
  local speed_mult = storage.prod and 0.85 or 1.0
  local crafts_per_min = (storage.rate / prod_mult)
  local craft_speed = tier.speed * qual.mult * speed_mult
  local crafts_per_machine = (60 / rec.craft_time) * craft_speed
  local machines = math.max(1, math.ceil(crafts_per_min / crafts_per_machine))
  return rec, tier, qual, crafts_per_min, machines
end

local function refresh_planner()
  local rec, tier, qual, crafts_per_min, machines = compute_plan()

  for key, r in pairs(RECIPES) do
    refs[r.btn].style = (key == storage.recipe) and "yellow_slot_button" or "slot_button"
  end

  refs.quality_icon.sprite = qual.sprite
  refs.recipe_heading.caption = rec.label .. " (" .. storage.rate .. " / min)"
  refs.machine_badge.sprite = tier.sprite
  refs.machine_badge.number = machines
  refs.machine_summary.caption = machines .. "x " .. tier.name .. " (" .. qual.name .. ")"
  refs.belt_bar.value = math.min(1, storage.rate / 900)

  -- Dynamically rebuild the ingredient breakdown table via clear() + add{}.
  refs.ingredient_table.clear()
  for _, ing in ipairs(rec.ingredients) do
    local per_min = math.ceil(crafts_per_min * ing.amount)
    refs.ingredient_table.add{
      type = "sprite-button",
      sprite = ing.sprite,
      number = per_min,
      tooltip = ing.name .. ": " .. per_min .. " / min",
    }
    refs.ingredient_table.add{
      type = "label",
      caption = ing.name .. " (" .. per_min .. "/m)",
    }
    refs.ingredient_table.add{
      type = "progressbar",
      value = math.min(1, per_min / 900),
      tooltip = math.floor(math.min(100, (per_min / 900) * 100)) .. "% of a yellow belt",
    }
  end
end

local function refresh_queue_summary()
  local total_machines = 0
  local count = 0
  for _, entry in pairs(storage.queue) do
    count = count + 1
    total_machines = total_machines + entry.machines
  end
  refs.queue_tab.caption = "Build Queue (" .. count .. ")"
  refs.queue_total.caption = "Total machines queued: " .. total_machines
  refs.clear_queue_btn.enabled = count > 0
  if count == 0 then
    refs.queue_list.clear()
    refs.queue_list.add{
      type = "label",
      name = "queue_empty",
      caption = "No lines queued yet. Click Add to Queue in Planner.",
    }
  end
end

local function add_current_to_queue()
  local rec, tier, qual, _, machines = compute_plan()
  local id = storage.next_id
  storage.next_id = id + 1

  if refs.queue_list.queue_empty then
    refs.queue_list.queue_empty.destroy()
  end

  local row = refs.queue_list.add{
    type = "flow",
    name = "queue_row_" .. id,
    direction = "horizontal",
    style = "plan_row",
  }
  row.add{ type = "sprite-button", sprite = rec.sprite, number = storage.rate, tooltip = rec.label }
  row.add{ type = "sprite-button", sprite = tier.sprite, number = machines, tooltip = tier.name }
  row.add{
    type = "label",
    caption = rec.label .. " | " .. machines .. "x " .. qual.name,
  }
  row.add{ type = "empty-widget", style = "plan_spacer" }
  row.add{
    type = "button",
    style = "plan_remove_btn",
    caption = "Remove",
    tags = { remove_id = id },
  }

  storage.queue[id] = { row = row, machines = machines, label = rec.label }
  refresh_queue_summary()
  game.print("Queued " .. machines .. "x " .. tier.name .. " for " .. rec.label .. " (" .. storage.rate .. "/min)")
end

script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  local tags = el.tags or {}
  if tags.recipe and RECIPES[tags.recipe] then
    storage.recipe = tags.recipe
    refresh_planner()
    game.print("Selected recipe: " .. RECIPES[tags.recipe].label)
  elseif tags.action == "add_queue" then
    add_current_to_queue()
  elseif tags.remove_id then
    local entry = storage.queue[tags.remove_id]
    if entry then
      if entry.row and entry.row.valid then entry.row.destroy() end
      storage.queue[tags.remove_id] = nil
      refresh_queue_summary()
      game.print("Removed " .. entry.label .. " from queue")
    end
  elseif tags.action == "clear_queue" then
    storage.queue = {}
    refresh_queue_summary()
    game.print("Cleared build queue")
  end
end)

script.on_event(defines.events.on_gui_checked_state_changed, function(event)
  local el = event.element
  if el.name == "prod_chk" then
    storage.prod = el.state
    refresh_planner()
    game.print("Productivity modules: " .. (storage.prod and "ON (+40% output)" or "OFF"))
  elseif el.tags and el.tags.tier and el.state then
    storage.tier = el.tags.tier
    refresh_planner()
    game.print("Switched to " .. TIERS[storage.tier].name)
  end
end)

script.on_event(defines.events.on_gui_selection_state_changed, function(event)
  if event.element.name == "quality_dd" then
    storage.quality = event.element.selected_index
    refresh_planner()
    game.print("Machine quality: " .. QUALITIES[storage.quality].name)
  end
end)

script.on_event(defines.events.on_gui_value_changed, function(event)
  if event.element.name == "rate_slider" then
    storage.rate = math.floor(event.element.slider_value)
    refs.rate_input.text = tostring(storage.rate)
    refresh_planner()
  end
end)

script.on_event(defines.events.on_gui_text_changed, function(event)
  if event.element.name == "rate_input" then
    local num = tonumber(event.text)
    if num and num >= 1 then
      storage.rate = math.min(9999, math.floor(num))
      refs.rate_slider.slider_value = math.max(10, math.min(300, storage.rate))
      refresh_planner()
    end
  end
end)

-- Populate initial live breakdown right away.
refresh_planner()
`,
  },
  {
    id: 'factorio-2-controls',
    label: 'Factorio 2.0 Controls (Switch, List Box, Rich Text)',
    source: `<fui-style name="ctrl_panel" type="frame_style" parent="inside_shallow_frame" padding="10" minimal_width="340" />
<fui-style name="ctrl_col" type="vertical_flow_style" parent="vertical_flow" vertical_spacing="8" />
<fui-style name="ctrl_row" type="horizontal_flow_style" parent="horizontal_flow" horizontal_spacing="10" vertical_align="center" />

<fui-frame name="ctrl_root" direction="vertical" caption="[img=item/electronic-circuit] Logistics Filter">
  <fui-frame direction="vertical" style="ctrl_panel">
    <fui-flow direction="vertical" style="ctrl_col">
      <fui-label>[color=#ffe6c0][font=default-bold]Target Item &amp; Mode[/font][/color]</fui-label>
      <fui-flow direction="horizontal" style="ctrl_row">
        <fui-choose-elem-button name="target_item" elem-type="item" elem-value="electronic-circuit" tooltip="Pick item filter" />
        <fui-choose-elem-button name="empty_slot" elem-type="fluid" tooltip="Pick fluid filter" />
        <fui-switch name="dispatch_mode" switch-state="right" allow-none-state="true" left-label-caption="Hold" right-label-caption="Auto" />
      </fui-flow>
      <fui-line direction="horizontal" />
      <fui-label>Destination Stops ([color=green]3 active[/color]):</fui-label>
      <fui-list-box name="station_list" items='["[item=iron-plate] Iron Smelter", "[item=copper-plate] Copper Hub", "[item=electronic-circuit] Green Chips"]' selected-index="1" />
    </fui-flow>
  </fui-frame>
</fui-frame>`,
    testLua: DEFAULT_TEST_LUA,
  },
];
