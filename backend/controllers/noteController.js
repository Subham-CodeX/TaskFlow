const Note = require("../models/Note");

const getNoteData = (body) => {
  const fields = [
    "title",
    "content",
    "color",
    "isPinned",
    "archived",
    "favorite",
  ];

  const data = {};

  for (const field of fields) {
    if (body[field] !== undefined) {
      data[field] = body[field];
    }
  }

  return data;
};


const getNotes = async (
  req,
  res
) => {
  try {

    const notes =
      await Note.find({
        userId: req.user.id,
      }).sort({
        isPinned: -1,
        updatedAt: -1,
      });

    res.status(200).json(notes);

  } catch (err) {

    console.error(
      "Get Notes Error:",
      err
    );

    res.status(500).json({
      message: err.message,
    });

  }
};


const createNote = async (req, res) => {
  try {
    const { clientNoteId } = req.body;

    const data = getNoteData(req.body);

    if (
      typeof data.content !== "string" ||
      !data.content.trim()
    ) {
      return res.status(400).json({
        message: "Note content is required",
      });
    }

    const noteData = {
      ...data,

      content: data.content.trim(),

      userId: req.user.id,
    };


    if (clientNoteId === undefined) {
      const note = await Note.create(
        noteData
      );

      return res.status(201).json(note);
    }


    if (
      typeof clientNoteId !== "string" ||
      !/^[a-f0-9]{24}$/.test(clientNoteId)
    ) {
      return res.status(400).json({
        message: "Invalid client note ID",
      });
    }

    const filter = {
      _id: clientNoteId,
      userId: req.user.id,
    };


    const existing = await Note.findOne(
      filter
    );

    if (existing) {
      return res.status(200).json(
        existing
      );
    }

    try {
      const note = await Note.create({
        ...noteData,

        _id: clientNoteId,
      });

      return res.status(201).json(note);

    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      const existingNote =
        await Note.findOne(filter);

      if (existingNote) {
        return res.status(200).json(
          existingNote
        );
      }

      return res.status(409).json({
        message: "Note ID conflict",
      });
    }

  } catch (error) {
    console.error(
      "[Notes] Creation failed:",
      error.name
    );

    return res.status(
      error.name === "ValidationError"
        ? 400
        : 500
    ).json({
      message: "Unable to create note",
    });
  }
};


const updateNote = async (
  req,
  res
) => {
  try {

    const note =
      await Note.findOneAndUpdate(
        {
          _id: req.params.id,

          userId: req.user.id,
        },

        {
          $set:
            getNoteData(
              req.body
            ),
        },

        {
          returnDocument: "after",

          runValidators: true,
        }
      );

    if (!note) {
      return res.status(404).json({
        message:
          "Note not found",
      });
    }

    res.status(200).json(note);

  } catch (err) {

    console.error(
      "Update Note Error:",
      err
    );

    res.status(500).json({
      message: err.message,
    });

  }
};

const deleteNote = async (
  req,
  res
) => {
  try {

    const note =
      await Note.findOneAndDelete({
        _id: req.params.id,

        userId: req.user.id,
      });

    if (!note) {
      return res.status(404).json({
        message:
          "Note not found",
      });
    }

    res.status(200).json({
      success: true,

      message:
        "Note deleted successfully",
    });

  } catch (err) {

    console.error(
      "Delete Note Error:",
      err
    );

    res.status(500).json({
      message: err.message,
    });

  }
};

module.exports = {
  getNotes,
  createNote,
  updateNote,
  deleteNote,
};