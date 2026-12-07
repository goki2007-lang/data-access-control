
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Dataset = require("../models/Dataset");
const AccessMapping = require("../models/AccessMapping");

const {
    protect,
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, requireRole("ADMIN"));

// Assign access
router.post("/assign", async (req, res) => {
    try {
        const { userId, datasetId } = req.body;

        if (!mongoose.isValidObjectId(userId) ||
            !mongoose.isValidObjectId(datasetId)) {
            return res.status(400).json({
                message: "Invalid user or dataset ID"
            });
        }

        const user = await User.findOne({
            _id: userId,
            role: "USER"
        });

        const dataset = await Dataset.findById(datasetId);

        if (!user || !dataset) {
            return res.status(404).json({
                message: "User or dataset not found"
            });
        }

        const mapping = await AccessMapping.create({
            userId,
            datasetId,
            assignedBy: req.user.id
        });

        res.status(201).json(mapping);

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "Dataset already assigned"
            });
        }

        res.status(400).json({
            message: "Access assignment failed"
        });
    }
});

// Revoke access
router.delete("/revoke", async (req, res) => {
    try {
        const { mappingId, userId, datasetId } = req.body;

        let mapping;

        if (mongoose.isValidObjectId(mappingId)) {
            mapping = await AccessMapping.findByIdAndDelete(
                mappingId
            );
        } else if (
            mongoose.isValidObjectId(userId) &&
            mongoose.isValidObjectId(datasetId)
        ) {
            mapping = await AccessMapping.findOneAndDelete({
                userId,
                datasetId
            });
        } else {
            return res.status(400).json({
                message: "Valid mapping or user/dataset IDs required"
            });
        }

        if (!mapping) {
            return res.status(404).json({
                message: "Access mapping not found"
            });
        }

        res.json({
            message: "Access revoked successfully"
        });

    } catch (error) {
        res.status(400).json({
            message: "Access revocation failed"
        });
    }
});

// List all access mappings
router.get("/", async (req, res) => {
    try {
        const mappings = await AccessMapping.find()
            .populate("userId", "name email")
            .populate("datasetId", "title category")
            .populate("assignedBy", "name email");

        res.json(mappings);

    } catch (error) {
        res.status(500).json({
            message: "Unable to retrieve access mappings"
        });
    }
});

module.exports = router;
