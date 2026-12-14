return {
  styles = {
    {
      name = "hub_card",
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 10,
      minimal_width = 460,
    },
    {
      name = "hub_inner_deep",
      type = "frame_style",
      parent = "inside_deep_frame",
      padding = 8,
      top_margin = 6,
    },
    {
      name = "hub_row",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
    {
      name = "hub_vflow",
      type = "vertical_flow_style",
      parent = "vertical_flow",
      vertical_spacing = 8,
    },
    {
      name = "hub_table",
      type = "table_style",
      parent = "table",
      horizontal_spacing = 10,
      vertical_spacing = 6,
    },
    {
      name = "hub_footer",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
    {
      name = "hub_drag_space",
      type = "empty_widget_style",
      parent = "draggable_space",
      horizontally_stretchable = "on",
      vertically_stretchable = "on",
      height = 32,
    },
    {
      name = "hub_accent_label",
      type = "label_style",
      parent = "heading_2_label",
      font_color = { 255, 224, 150 },
    },
  },
  root = {
    type = "frame",
    name = "platform_window",
    direction = "vertical",
    caption = "Space Platform Logistics Hub",
    children = {
      {
        type = "frame",
        name = "route_banner",
        style = "subheader_frame",
        direction = "horizontal",
        children = {
          {
            type = "flow",
            style = "hub_row",
            direction = "horizontal",
            children = {
              {
                type = "sprite",
                tooltip = "Origin: Nauvis",
                sprite = "space-location/nauvis",
              },
              {
                type = "label",
                style = "hub_accent_label",
                caption = "Nauvis Orbit to Vulcanus Orbit",
              },
              {
                type = "sprite",
                tooltip = "Destination: Vulcanus",
                sprite = "space-location/vulcanus",
              },
              {
                type = "empty-widget",
              },
              {
                type = "sprite",
                tooltip = "Thrusters ready",
                sprite = "utility/check_mark_green",
              },
              {
                type = "label",
                style = "caption_label",
                caption = "Ready",
              },
            },
          },
        },
      },
      {
        type = "tabbed-pane",
        name = "hub_tabs",
        selected_index = 1,
        children = {
          {
            type = "tab",
            name = "requests_tab",
            caption = "Orbital Requests",
            children = {
              {
                type = "frame",
                style = "hub_card",
                direction = "vertical",
                children = {
                  {
                    type = "label",
                    style = "heading_2_label",
                    caption = "Active Cargo Manifest",
                  },
                  {
                    type = "frame",
                    style = "hub_inner_deep",
                    direction = "vertical",
                    children = {
                      {
                        type = "table",
                        name = "request_table",
                        style = "hub_table",
                        column_count = 4,
                        children = {
                          {
                            type = "sprite-button",
                            name = "req_circuits",
                            tooltip = "Electronic circuit",
                            sprite = "item/electronic-circuit",
                            number = 400,
                          },
                          {
                            type = "label",
                            caption = "Electronic circuit",
                          },
                          {
                            type = "progressbar",
                            name = "bar_circuits",
                            value = 0.92,
                          },
                          {
                            type = "button",
                            name = "ping_circuits",
                            style = "tool_button",
                            caption = "Pin",
                            tags = { item = "electronic-circuit" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_lds",
                            tooltip = "Low density structure",
                            sprite = "item/low-density-structure",
                            number = 150,
                          },
                          {
                            type = "label",
                            caption = "Low density structure",
                          },
                          {
                            type = "progressbar",
                            name = "bar_lds",
                            value = 0.74,
                          },
                          {
                            type = "button",
                            name = "ping_lds",
                            style = "tool_button",
                            caption = "Pin",
                            tags = { item = "low-density-structure" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_tungsten",
                            tooltip = "Tungsten plate",
                            sprite = "item/tungsten-plate",
                            number = 220,
                          },
                          {
                            type = "label",
                            caption = "Tungsten plate",
                          },
                          {
                            type = "progressbar",
                            name = "bar_tungsten",
                            value = 0.58,
                          },
                          {
                            type = "button",
                            name = "ping_tungsten",
                            style = "tool_button",
                            caption = "Pin",
                            tags = { item = "tungsten-plate" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_carbon",
                            tooltip = "Carbon fiber",
                            sprite = "item/carbon-fiber",
                            number = 120,
                          },
                          {
                            type = "label",
                            caption = "Carbon fiber",
                          },
                          {
                            type = "progressbar",
                            name = "bar_carbon",
                            value = 0.81,
                          },
                          {
                            type = "button",
                            name = "ping_carbon",
                            style = "tool_button",
                            caption = "Pin",
                            tags = { item = "carbon-fiber" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_holmium",
                            tooltip = "Holmium plate",
                            sprite = "item/holmium-plate",
                            number = 90,
                          },
                          {
                            type = "label",
                            caption = "Holmium plate",
                          },
                          {
                            type = "progressbar",
                            name = "bar_holmium",
                            value = 0.45,
                          },
                          {
                            type = "button",
                            name = "ping_holmium",
                            style = "tool_button",
                            caption = "Pin",
                            tags = { item = "holmium-plate" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_steel",
                            tooltip = "Steel plate",
                            sprite = "item/steel-plate",
                            number = 300,
                          },
                          {
                            type = "label",
                            caption = "Steel plate",
                          },
                          {
                            type = "progressbar",
                            name = "bar_steel",
                            value = 1,
                          },
                          {
                            type = "button",
                            name = "ping_steel",
                            style = "tool_button",
                            caption = "Pin",
                            tags = { item = "steel-plate" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type = "tab",
            name = "fuel_tab",
            caption = "Cargo & Fuel",
            children = {
              {
                type = "frame",
                style = "hub_card",
                direction = "vertical",
                children = {
                  {
                    type = "label",
                    style = "heading_2_label",
                    caption = "Propellant Tanks",
                  },
                  {
                    type = "frame",
                    style = "hub_inner_deep",
                    direction = "vertical",
                    children = {
                      {
                        type = "table",
                        name = "tank_table",
                        style = "hub_table",
                        column_count = 3,
                        children = {
                          {
                            type = "sprite",
                            tooltip = "Thruster fuel",
                            sprite = "fluid/thruster-fuel",
                          },
                          {
                            type = "label",
                            caption = "Thruster fuel (24k / 25k)",
                          },
                          {
                            type = "progressbar",
                            name = "fuel_bar",
                            value = 0.96,
                          },
                          {
                            type = "sprite",
                            tooltip = "Thruster oxidizer",
                            sprite = "fluid/thruster-oxidizer",
                          },
                          {
                            type = "label",
                            caption = "Thruster oxidizer (21k / 25k)",
                          },
                          {
                            type = "progressbar",
                            name = "oxidizer_bar",
                            value = 0.84,
                          },
                          {
                            type = "sprite",
                            tooltip = "Cargo bay utilization",
                            sprite = "utility/warning_icon",
                          },
                          {
                            type = "label",
                            caption = "Cargo bay (71% full)",
                          },
                          {
                            type = "progressbar",
                            name = "cargo_bar",
                            value = 0.71,
                          },
                        },
                      },
                    },
                  },
                  {
                    type = "label",
                    style = "heading_2_label",
                    caption = "Reachable Planets",
                  },
                  {
                    type = "flow",
                    style = "hub_row",
                    direction = "horizontal",
                    children = {
                      {
                        type = "sprite-button",
                        name = "dest_nauvis",
                        tooltip = "Nauvis",
                        sprite = "space-location/nauvis",
                      },
                      {
                        type = "sprite-button",
                        name = "dest_vulcanus",
                        tooltip = "Vulcanus",
                        sprite = "space-location/vulcanus",
                      },
                      {
                        type = "sprite-button",
                        name = "dest_fulgora",
                        tooltip = "Fulgora",
                        sprite = "space-location/fulgora",
                      },
                      {
                        type = "sprite-button",
                        name = "dest_gleba",
                        tooltip = "Gleba",
                        sprite = "space-location/gleba",
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type = "tab",
            name = "settings_tab",
            caption = "Route Settings",
            children = {
              {
                type = "frame",
                style = "hub_card",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "hub_vflow",
                    direction = "vertical",
                    children = {
                      {
                        type = "label",
                        style = "heading_2_label",
                        caption = "Flight Parameters",
                      },
                      {
                        type = "table",
                        name = "settings_table",
                        style = "hub_table",
                        column_count = 2,
                        children = {
                          {
                            type = "label",
                            caption = "Target planet:",
                          },
                          {
                            type = "drop-down",
                            name = "target_planet",
                            items = { "Vulcanus", "Fulgora", "Gleba", "Nauvis" },
                            selected_index = 1,
                          },
                          {
                            type = "label",
                            caption = "Min payload (stacks):",
                          },
                          {
                            type = "textfield",
                            name = "min_payload",
                            text = "12",
                          },
                          {
                            type = "label",
                            caption = "Thruster throttle (%):",
                          },
                          {
                            type = "slider",
                            name = "throttle_slider",
                            value = 80,
                            minimum_value = 10,
                            maximum_value = 100,
                          },
                        },
                      },
                      {
                        type = "checkbox",
                        name = "auto_dispatch",
                        caption = "Auto-dispatch when all requests filled",
                        state = true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      {
        type = "line",
        direction = "horizontal",
      },
      {
        type = "flow",
        name = "footer_flow",
        style = "hub_footer",
        direction = "horizontal",
        children = {
          {
            type = "button",
            name = "cancel_btn",
            style = "red_back_button",
            caption = "Close",
            tags = { action = "close" },
          },
          {
            type = "empty-widget",
            style = "hub_drag_space",
          },
          {
            type = "button",
            name = "dispatch_btn",
            style = "confirm_button",
            caption = "Dispatch Platform",
            tags = { action = "dispatch" },
          },
        },
      },
    },
  },
}

