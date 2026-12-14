return {
  styles = {
    {
      name = "offer_card",
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 10,
    },
    {
      name = "offer_row",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 10,
      vertical_align = "center",
    },
  },
  root = {
    type = "frame",
    name = "market_window",
    direction = "vertical",
    caption = "Orbital Trade Offer",
    children = {
      {
        type = "frame",
        style = "offer_card",
        direction = "vertical",
        children = {
          {
            type = "flow",
            style = "offer_row",
            direction = "horizontal",
            children = {
              {
                type = "sprite-button",
                name = "offer_icon",
                tooltip = "Electronic circuits",
                sprite = "item/electronic-circuit",
                number = 200,
              },
              {
                type = "flow",
                direction = "vertical",
                children = {
                  {
                    type = "label",
                    caption = "Circuit Shipment",
                  },
                  {
                    type = "progressbar",
                    name = "stock_bar",
                    value = 0.72,
                  },
                },
              },
              {
                type = "button",
                name = "accept_btn",
                style = "confirm_button",
                caption = "Accept",
                tags = { action = "accept" },
              },
            },
          },
          {
            type = "line",
            direction = "horizontal",
          },
          {
            type = "table",
            name = "cost_grid",
            column_count = 3,
            children = {
              {
                type = "label",
                caption = "Reward:",
              },
              {
                type = "sprite-button",
                sprite = "item/copper-plate",
                number = 400,
              },
              {
                type = "button",
                style = "red_button",
                caption = "Decline",
              },
            },
          },
        },
      },
    },
  },
}

