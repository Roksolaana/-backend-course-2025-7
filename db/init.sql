CREATE DATABASE IF NOT EXISTS inventory_db;

-- Використання бази даних
USE inventory_db;

-- Видалення таблиці якщо вона існує
DROP TABLE IF EXISTS inventory;

-- Створення таблиці
CREATE TABLE inventory (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    photo VARCHAR(255)
);