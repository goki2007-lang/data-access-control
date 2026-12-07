
const express = require("express");
const mongoose = require("mongoose");
const Dataset = require("../models/Dataset");
const AccessMapping = require("../models/AccessMapping");

const {
    protect,
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);

// ADMIN: Create dataset
router.post("/", requireRole("ADMIN"), async (req, res) => {
    try {
        const {
            title, description, category, content
        } = req.body;

        const dataset = await Dataset.create({
            title,
            description,
            category,
            content,
            createdBy: req.user.id
        });

        res.status(201).json(dataset);

    } catch (error) {
        res.status(400).json({
            message: "Dataset creation failed"
        });
    }
});

// ADMIN: All datasets
// USER: Assigned datasets only
router.get("/", async (req, res) => {
    try {
        if (req.user.role === "ADMIN") {
            return res.json(await Dataset.find());
        }

        const mappings = await AccessMapping.find({
            userId: req.user.id
        });

        const datasetIds = mappings.map(
            mapping => mapping.datasetId
        );

        const datasets = await Dataset.find({
            _id: { $in: datasetIds }
        });

        res.json(datasets);

    } catch (error) {
        res.status(500).json({
            message: "Unable to retrieve datasets"
        });
    }
});

// Read a specific dataset
router.get("/:id", async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                message: "Invalid dataset ID"
            });
        }

        if (req.user.role === "USER") {
            const access = await AccessMapping.findOne({
                userId: req.user.id,
                datasetId: req.params.id
            });

            if (!access) {
                return res.status(403).json({
                    message: "Access Denied"
                });
            }
        }

        const dataset = await Dataset.findById(
            req.params.id
        );

        if (!dataset) {
            return res.status(404).json({
                message: "Dataset not found"
            });
        }

        res.json(dataset);

    } catch (error) {
        res.status(500).json({
            message: "Unable to retrieve dataset"
        });
    }
});

// ADMIN: Update dataset
router.put("/:id", requireRole("ADMIN"), async (req, res) => {
    try {
        const allowedFields = [
            "title", "description", "category", "content"
        ];

        const updates = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        const dataset = await Dataset.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        );

        if (!dataset) {
            return res.status(404).json({
                message: "Dataset not found"
            });
        }

        res.json(dataset);

    } catch (error) {
        res.status(400).json({
            message: "Dataset update failed"
        });
    }
});

// ADMIN: Delete dataset and mappings
router.delete("/:id", requireRole("ADMIN"), async (req, res) => {
    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            const dataset = await Dataset.findByIdAndDelete(
                req.params.id,
                { session }
            );

            if (!dataset) {
                const error = new Error("Dataset not found");
                error.status = 404;
                throw error;
            }

            await AccessMapping.deleteMany(
                { datasetId: req.params.id },
                { session }
            );
        });

        res.json({
            message: "Dataset deleted successfully"
        });

    } catch (error) {
        res.status(error.status || 400).json({
            message: "Dataset deletion failed"
        });
    } finally {
        await session.endSession();
    }
});

module.exports = router;
