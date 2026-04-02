const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const messageModel = require("../schemas/message");
const { checkLogin } = require("../utils/authHandler");

// GET /messages/:userId - get all messages between current user and target user
router.get("/:userId", checkLogin, async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const targetUserId = req.params.userId;

    // Validate targetUserId format
    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      return res.status(400).send({ message: "Invalid user ID" });
    }

    const messages = await messageModel
      .find({
        $or: [
          { from: currentUserId, to: targetUserId },
          { from: targetUserId, to: currentUserId }
        ]
      })
      .sort({ createdAt: 1 }) // sort by oldest first
      .populate("from", "username avatarUrl")
      .populate("to", "username avatarUrl");

    res.send(messages);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: "Server error" });
  }
});

// POST /messages - send a new message
router.post("/", checkLogin, async (req, res) => {
  try {
    const { to, type, text } = req.body;
    const from = req.user._id;

    if (!to || !type || !text) {
      return res.status(400).send({ message: "Missing required fields: to, type, text" });
    }

    if (!mongoose.Types.ObjectId.isValid(to)) {
      return res.status(400).send({ message: "Invalid recipient user ID" });
    }

    if (to === from.toString()) {
      return res.status(400).send({ message: "Cannot send message to yourself" });
    }

    if (!["file", "text"].includes(type)) {
      return res.status(400).send({ message: "Type must be 'file' or 'text'" });
    }

    const newMessage = new messageModel({
      from,
      to,
      messageContent: {
        type,
        text
      }
    });

    await newMessage.save();

    // Populate user info for response
    const populated = await messageModel
      .findById(newMessage._id)
      .populate("from", "username avatarUrl")
      .populate("to", "username avatarUrl");

    res.status(201).send(populated);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: "Server error" });
  }
});

// GET /messages - get last message from each conversation
router.get("/", checkLogin, async (req, res) => {
  try {
    const currentUserId = req.user._id;

    // Get all messages where current user is involved
    const allMessages = await messageModel
      .find({
        $or: [
          { from: currentUserId },
          { to: currentUserId }
        ]
      })
      .sort({ createdAt: -1 })
      .populate("from", "username avatarUrl")
      .populate("to", "username avatarUrl");

    // Group by conversation partner (unique pair)
    const seenPairs = new Set();
    const lastMessages = [];

    for (const msg of allMessages) {
      const partnerId = msg.from._id.equals(currentUserId) ? msg.to._id.toString() : msg.from._id.toString();
      const pairKey = [currentUserId.toString(), partnerId].sort().join('_');
      
      if (!seenPairs.has(pairKey)) {
        seenPairs.add(pairKey);
        lastMessages.push(msg);
      }
    }

    // Sort by most recent
    lastMessages.sort((a, b) => b.createdAt - a.createdAt);

    res.send(lastMessages);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: "Server error" });
  }
});

module.exports = router;