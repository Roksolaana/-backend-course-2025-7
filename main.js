import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import multer from "multer";
import bodyParser from "body-parser";
import swaggerUi from "swagger-ui-express";
import swaggerJsdoc from "swagger-jsdoc";
import { v4 as uuidv4 } from "uuid";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

// 1. Ініціалізація змінних оточення
dotenv.config();

// Налаштування беруться з .env або дефолтні значення
const PORT = process.env.PORT || 8000;
const HOST = process.env.HOST || "0.0.0.0";
const CACHE_DIR = process.env.CACHE_DIR || "cache";

// 2. Налаштування підключення до бази даних MySQL
const pool = mysql.createPool({
  host: process.env.DB_HOST || "db",
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || "user",
  password: process.env.DB_PASSWORD || "userpassword",
  database: process.env.DB_NAME || "inventory_db",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

const ensureDirs = async () => {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.mkdir("photos", { recursive: true });
};

const app = express();
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("."));

const upload = multer({ dest: "photos/" });

const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Inventory API",
      version: "1.0.0",
      description: "Inventory service documentation (Lab №7 Docker + MySQL)",
    },
    servers: [
      {
        url: `http://localhost:${PORT}`,
      },
    ],
  },
  apis: ["./main.js"],
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// --- API ENDPOINTS ---

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Register a new inventory item
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *                 description: Item name
 *               description:
 *                 type: string
 *                 description: Item description
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: Item photo
 *     responses:
 *       201:
 *         description: Created
 *       400:
 *         description: Missing name field
 */
app.post("/register", upload.single("photo"), async (req, res) => {
  const { inventory_name, description } = req.body;

  if (!inventory_name) {
    return res.status(400).send("Bad Request: Missing inventory_name");
  }

  const newItem = {
    id: uuidv4(),
    name: inventory_name,
    description: description || "",
    photo: req.file ? `/photos/${req.file.filename}` : null,
  };

  try {
    await pool.execute(
      "INSERT INTO inventory (id, name, description, photo) VALUES (?, ?, ?, ?)",
      [newItem.id, newItem.name, newItem.description, newItem.photo]
    );
    res.status(201).json({ message: "Created", item: newItem });
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Get full inventory list
 *     responses:
 *       200:
 *         description: OK
 */
app.get("/inventory", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM inventory");
    res.status(200).json(rows);
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Get one inventory item by ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Inventory item ID
 *     responses:
 *       200:
 *         description: OK
 *       404:
 *         description: Not found
 */
app.get("/inventory/:id", async (req, res) => {
  try {
    const [rows] = await pool.execute("SELECT * FROM inventory WHERE id = ?", [
      req.params.id,
    ]);
    if (rows.length === 0) return res.status(404).send("Not Found");
    res.status(200).json(rows[0]);
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: Update item information
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Inventory item ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 description: New item name
 *               description:
 *                 type: string
 *                 description: New item description
 *     responses:
 *       200:
 *         description: Updated
 *       404:
 *         description: Not found
 */
app.put("/inventory/:id", async (req, res) => {
  const { name, description } = req.body;

  try {
    const [check] = await pool.execute(
      "SELECT * FROM inventory WHERE id = ?",
      [req.params.id]
    );
    if (check.length === 0) return res.status(404).send("Not Found");

    const fields = [];
    const values = [];
    if (name) {
      fields.push("name = ?");
      values.push(name);
    }
    if (description) {
      fields.push("description = ?");
      values.push(description);
    }

    if (fields.length > 0) {
      values.push(req.params.id);
      const sql = `UPDATE inventory SET ${fields.join(", ")} WHERE id = ?`;
      await pool.execute(sql, values);
    }

    const [updated] = await pool.execute(
      "SELECT * FROM inventory WHERE id = ?",
      [req.params.id]
    );
    res.status(200).json({ message: "Updated", item: updated[0] });
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Download item photo
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Inventory item ID
 *     responses:
 *       200:
 *         description: OK (JPEG image)
 *       404:
 *         description: Not found
 */
app.get("/inventory/:id/photo", async (req, res) => {
  try {
    const [rows] = await pool.execute(
      "SELECT photo FROM inventory WHERE id = ?",
      [req.params.id]
    );

    if (rows.length === 0 || !rows[0].photo)
      return res.status(404).send("Not Found");

    const filePath = path.join(".", rows[0].photo);
    res.setHeader("Content-Type", "image/jpeg");
    res.status(200).sendFile(filePath, { root: "." });
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: Update item photo
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Inventory item ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: New photo file
 *     responses:
 *       200:
 *         description: Photo updated
 *       404:
 *         description: Not found
 */
app.put("/inventory/:id/photo", upload.single("photo"), async (req, res) => {
  if (!req.file) return res.status(400).send("No file uploaded");

  try {
    const photoPath = `/photos/${req.file.filename}`;
    const [result] = await pool.execute(
      "UPDATE inventory SET photo = ? WHERE id = ?",
      [photoPath, req.params.id]
    );

    if (result.affectedRows === 0) return res.status(404).send("Not Found");

    res.status(200).json({ message: "Photo updated", photo: photoPath });
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: Delete inventory item
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Inventory item ID
 *     responses:
 *       200:
 *         description: Deleted
 *       404:
 *         description: Not found
 */
app.delete("/inventory/:id", async (req, res) => {
  try {
    const [result] = await pool.execute("DELETE FROM inventory WHERE id = ?", [
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).send("Not Found");
    res.status(200).json({ message: "Deleted" });
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

/**
 * @swagger
 * /search:
 *   post:
 *     summary: Search inventory item by ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 description: Inventory item ID
 *               includePhoto:
 *                 type: string
 *                 enum: [on]
 *                 description: Set to 'on' to include photo URL
 *     responses:
 *       200:
 *         description: OK
 *       404:
 *         description: Not found
 */
app.post("/search", async (req, res) => {
  const { id, includePhoto } = req.body;
  if (!id) return res.status(400).send("Bad Request: Missing ID");

  try {
    const [rows] = await pool.execute("SELECT * FROM inventory WHERE id = ?", [
      id,
    ]);
    if (rows.length === 0) return res.status(404).send("Not Found");

    const item = rows[0];
    let result = {
      id: item.id,
      name: item.name,
      description: item.description,
    };

    if (includePhoto === "on") {
      result.photo = item.photo;
    }

    res.status(200).json(result);
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).send("Database Error");
  }
});

app.get("/RegisterForm.html", (req, res) => {
  res.sendFile(path.join(process.cwd(), "RegisterForm.html"));
});

app.get("/SearchForm.html", (req, res) => {
  res.sendFile(path.join(process.cwd(), "SearchForm.html"));
});

app.use((req, res) => {
  res.status(405).send("Method Not Allowed");
});

// Запуск сервера
await ensureDirs();

app.listen(PORT, HOST, () => {
  console.log(`Inventory service running at http://${HOST}:${PORT}`);
  console.log(`Swagger docs available at http://${HOST}:${PORT}/docs`);
});