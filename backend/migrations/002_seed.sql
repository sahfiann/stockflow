INSERT INTO products (sku, name, price, stock, is_active) VALUES
    ('SKU-001', 'ThinkPad USB-C Dock Gen 2', 2450000, 15, TRUE),
    ('SKU-002', 'Logitech MX Master 3S Mouse', 1550000, 24, TRUE),
    ('SKU-003', 'Keychron K2 Mechanical Keyboard', 1350000, 8, TRUE),
    ('SKU-004', 'Dell UltraSharp 27 4K Monitor', 7200000, 4, TRUE),
    ('SKU-005', 'Samsung T7 Shield 1TB SSD', 1650000, 30, TRUE),
    ('SKU-006', 'UGREEN 100W GaN Charger', 580000, 40, TRUE),
    ('SKU-007', 'Anker PowerCore 20000mAh', 690000, 6, TRUE),
    ('SKU-008', 'Sony WH-1000XM5 Headphones', 4890000, 0, TRUE),
    ('SKU-009', 'TP-Link Archer AX73 WiFi 6 Router', 1420000, 12, TRUE),
    ('SKU-010', 'Cat6 Ethernet Patch Cable 5m', 65000, 85, TRUE),
    ('SKU-011', 'HDMI 2.1 Braided Cable 2m', 120000, 19, FALSE),
    ('SKU-012', 'Webcam Logitech C920 HD Pro', 1150000, 10, TRUE);


INSERT INTO stock_movements (product_id, type, qty, note, created_at) VALUES
    (1, 'in', 17, 'Initial warehouse stock', now() - interval '3 days'),
    (1, 'out', 2, 'Order #1 fulfillment', now() - interval '1 day'),
    (2, 'in', 25, 'Initial warehouse stock', now() - interval '3 days'),
    (2, 'out', 1, 'Order #1 fulfillment', now() - interval '1 day'),
    (3, 'in', 10, 'Initial warehouse stock', now() - interval '2 days'),
    (3, 'out', 2, 'Order #2 fulfillment', now() - interval '5 hours'),
    (4, 'in', 4, 'Initial warehouse stock', now() - interval '2 days'),
    (5, 'in', 30, 'Restock supplier batch A', now() - interval '12 hours'),
    (6, 'in', 40, 'Restock supplier batch A', now() - interval '12 hours'),
    (7, 'in', 6, 'Initial warehouse stock', now() - interval '1 day'),
    (8, 'in', 5, 'Initial warehouse stock', now() - interval '4 days'),
    (8, 'out', 5, 'Clearance bulk dispatch', now() - interval '6 hours'),
    (9, 'in', 12, 'Initial warehouse stock', now() - interval '2 days'),
    (10, 'in', 85, 'Initial warehouse stock', now() - interval '2 days');

-- 2 sampel sales order
INSERT INTO sales_orders (customer, status, total, created_at) VALUES
    ('PT Nusantara Digital', 'CREATED', 6450000, now() - interval '1 day'),
    ('CV Maju Bersama', 'CREATED', 2700000, now() - interval '5 hours');

INSERT INTO sales_order_items (order_id, sku, qty, unit_price) VALUES
    (1, 'SKU-001', 2, 2450000),
    (1, 'SKU-002', 1, 1550000),
    (2, 'SKU-003', 2, 1350000);