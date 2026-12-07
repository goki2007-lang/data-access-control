
const mongoose = require("mongoose");

const accessMappingSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    datasetId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Dataset",
        required: true
    },
    assignedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    assignedAt: {
        type: Date,
        default: Date.now
    }
});

accessMappingSchema.index(
    { userId: 1, datasetId: 1 },
    { unique: true }
);

module.exports = mongoose.model(
    "AccessMapping",
    accessMappingSchema
);
