
const express = require("express");
const User = require("../models/User");

const {
    protect,
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.get(
    "/",
    protect,
    requireRole("ADMIN"),
    async (req, res) => {
        try {
            const users = await User.find({
                role: "USER"
            }).select("name email role");

            res.json(users);

        } catch (error) {
            res.status(500).json({
                message: "Unable to retrieve users"
            });
        }
    }
);

module.exports = router;
