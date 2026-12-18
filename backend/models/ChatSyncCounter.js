const mongoose = require("mongoose");
const schema = new mongoose.Schema({ _id: String, value: { type: Number, required: true } }, { versionKey: false });
module.exports = mongoose.model("ChatSyncCounter", schema);
