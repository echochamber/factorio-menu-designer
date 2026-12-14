return {
  styles = {
    {
      name = "stat_panel",
      type = "frame_style",
      parent = "inside_deep_frame",
      padding = 8,
      minimal_width = 320,
    },
    {
      name = "stat_flow",
      type = "vertical_flow_style",
      parent = "vertical_flow",
      vertical_spacing = 8,
    },
    {
      name = "stat_grid",
      type = "table_style",
      parent = "table",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
  },
  root = {
    type = "frame",
    name = "monitor_root",
    direction = "vertical",
    caption = "Outpost Monitor",
    children = {
      {
        type = "tabbed-pane",
        name = "main_tabs",
        selected_index = 1,
        children = {
          {
            type = "tab",
            name = "power_tab",
            caption = "Power",
            children = {
              {
                type = "frame",
                style = "stat_panel",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "stat_flow",
                    direction = "vertical",
                    children = {
                      {
                        type = "label",
                        caption = "Accumulator charge",
                      },
                      {
                        type = "progressbar",
                        name = "power_bar",
                        value = 0.84,
                      },
                      {
                        type = "checkbox",
                        name = "alerts_chk",
                        caption = "Enable low-power alarm",
                        state = true,
                      },
                      {
                        type = "drop-down",
                        name = "priority_dd",
                        items = { "High", "Normal", "Low" },
                        selected_index = 1,
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type = "tab",
            name = "alerts_tab",
            caption = "Logistics",
            children = {
              {
                type = "frame",
                style = "stat_panel",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "stat_flow",
                    direction = "vertical",
                    children = {
                      {
                        type = "table",
                        name = "alert_grid",
                        style = "stat_grid",
                        column_count = 2,
                        children = {
                          {
                            type = "sprite-button",
                            sprite = "item/iron-plate",
                            number = 1200,
                          },
                          {
                            type = "textfield",
                            name = "target_input",
                            text = "1500",
                          },
                        },
                      },
                      {
                        type = "slider",
                        name = "threshold_slider",
                        value = 65,
                        minimum_value = 0,
                        maximum_value = 100,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}

