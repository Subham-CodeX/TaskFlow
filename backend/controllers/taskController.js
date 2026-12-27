const mongoose = require("mongoose");
const Task = require("../models/Task");

const getTaskData = (body) => {

  const data = {};

  if (
    body.title !== undefined
  ) {
    data.title = body.title;
  }

  if (
    body.description !== undefined
  ) {
    data.description =
      body.description;
  }

  if (
    body.category !== undefined
  ) {
    data.category =
      body.category;
  }

  if (
    body.priority !== undefined
  ) {
    data.priority =
      body.priority;
  }

  if (
    body.date !== undefined
  ) {
    data.date = body.date;
  }

  if (
    body.startTime !== undefined
  ) {
    data.startTime =
      body.startTime;
  }

  if (
    body.endTime !== undefined
  ) {
    data.endTime =
      body.endTime;
  }

  return data;
};


exports.createTask = async (req, res) => {
  try {
    const { clientTaskId } = req.body;

    const data = getTaskData(req.body);

    if (
      typeof data.title !== "string" ||
      !data.title.trim()
    ) {
      return res.status(400).json({
        message: "Task title is required",
      });
    }

    data.title = data.title.trim();

    const taskData = {
      ...data,
      userId: req.user.id,
      completed: false,
      isTemplate: false,
    };


    if (clientTaskId === undefined) {
      const task = await Task.create(taskData);

      return res.status(201).json(task);
    }


    if (
      typeof clientTaskId !== "string" ||
      !/^[a-f0-9]{24}$/.test(clientTaskId)
    ) {
      return res.status(400).json({
        message: "Invalid client task ID",
      });
    }

    const filter = {
      _id: clientTaskId,
      userId: req.user.id,
      isTemplate: false,
    };


    const existingTask = await Task.findOne(filter);

    if (existingTask) {
      return res.status(200).json(existingTask);
    }

    try {
      const task = await Task.create({
        ...taskData,
        _id: clientTaskId,
      });

      return res.status(201).json(task);

    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      const existing = await Task.findOne(filter);

      if (existing) {
        return res.status(200).json(existing);
      }

      return res.status(409).json({
        message: "Task ID conflict",
      });
    }

  } catch (error) {
    console.error(
      "[Tasks] Creation failed:",
      error.name
    );

    return res.status(500).json({
      message: "Unable to create task",
    });
  }
};


exports.createTemplate = async (req, res) => {
  try {
    const { clientTemplateId } = req.body;

    const data = getTaskData(req.body);

    if (
      typeof data.title !== "string" ||
      !data.title.trim()
    ) {
      return res.status(400).json({
        message: "Template title is required",
      });
    }

    data.title = data.title.trim();

    const templateData = {
      ...data,

      userId: req.user.id,

      completed: false,
      isTemplate: true,
    };


    if (clientTemplateId === undefined) {
      const template = await Task.create(
        templateData
      );

      return res.status(201).json(template);
    }


    if (
      typeof clientTemplateId !== "string" ||
      !/^[a-f0-9]{24}$/.test(clientTemplateId)
    ) {
      return res.status(400).json({
        message: "Invalid client template ID",
      });
    }

    const filter = {
      _id: clientTemplateId,
      userId: req.user.id,
      isTemplate: true,
    };

    const existing = await Task.findOne(
      filter
    );

    if (existing) {
      return res.status(200).json(existing);
    }

    try {
      const template = await Task.create({
        ...templateData,
        _id: clientTemplateId,
      });

      return res.status(201).json(template);

    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }


      const existingTemplate =
        await Task.findOne(filter);

      if (existingTemplate) {
        return res.status(200).json(
          existingTemplate
        );
      }

      return res.status(409).json({
        message: "Template ID conflict",
      });
    }

  } catch (error) {
    console.error(
      "[Templates] Creation failed:",
      error.name
    );

    return res.status(
      error.name === "ValidationError"
        ? 400
        : 500
    ).json({
      message: "Unable to create template",
    });
  }
};


exports.getTasks = async (
  req,
  res
) => {
  try {

    const tasks =
      await Task.find({
        userId: req.user.id,
        isTemplate: false,
      }).sort({
        createdAt: -1,
      });

    res.status(200).json(tasks);

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};

exports.updateTask = async (
  req,
  res
) => {
  try {

    const { id } = req.params;

    if (
      !mongoose.Types.ObjectId.isValid(id)
    ) {
      return res.status(400).json({
        message: "Invalid Task ID",
      });
    }


    const updateData =
      getTaskData(req.body);


    if (
      typeof req.body.completed ===
      "boolean"
    ) {
      updateData.completed =
        req.body.completed;
    }


    const task =
      await Task.findOneAndUpdate(
        {
          _id: id,

          userId: req.user.id,

          isTemplate: false,
        },

        {
          $set: updateData,
        },

        {
          returnDocument: "after",
          runValidators: true,
        }
      );


    if (!task) {
      return res.status(404).json({
        message: "Task not found",
      });
    }


    res.status(200).json(task);

  } catch (error) {

    console.error(
      "Update Task Error:",
      error
    );

    res.status(500).json({
      message: error.message,
    });

  }
};


exports.deleteTask = async (
  req,
  res
) => {
  try {

    const { id } =
      req.params;

    if (
      !mongoose.Types.ObjectId.isValid(id)
    ) {
      return res.status(400).json({
        message:
          "Invalid Task ID",
      });
    }

    const task =
      await Task.findOneAndDelete({
        _id: id,

        userId: req.user.id,

        isTemplate: false,
      });

    if (!task) {
      return res.status(404).json({
        message:
          "Task not found",
      });
    }

    res.status(200).json({
      success: true,

      message:
        "Task deleted successfully",
    });

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};


exports.getTemplates = async (
  req,
  res
) => {
  try {

    const templates =
      await Task.find({
        userId: req.user.id,

        isTemplate: true,
      }).sort({
        createdAt: -1,
      });

    res.status(200).json(
      templates
    );

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};


exports.deleteTemplate = async (
  req,
  res
) => {
  try {

    const { id } =
      req.params;

    if (
      !mongoose.Types.ObjectId.isValid(id)
    ) {
      return res.status(400).json({
        message:
          "Invalid Template ID",
      });
    }

    const template =
      await Task.findOneAndDelete({
        _id: id,

        userId: req.user.id,

        isTemplate: true,
      });

    if (!template) {
      return res.status(404).json({
        message:
          "Template not found",
      });
    }

    res.json({
      success: true,

      message:
        "Template deleted successfully",
    });

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};

exports.updateTemplate = async (
  req,
  res
) => {
  try {

    const { id } =
      req.params;

    if (
      !mongoose.Types.ObjectId.isValid(id)
    ) {
      return res.status(400).json({
        message:
          "Invalid Template ID",
      });
    }

    const template =
      await Task.findOneAndUpdate(
        {
          _id: id,

          userId: req.user.id,

          isTemplate: true,
        },

        {
          $set: getTaskData(
            req.body
          ),
        },

        {
          returnDocument: "after",
          runValidators: true,
        }
      );

    if (!template) {
      return res.status(404).json({
        message:
          "Template not found",
      });
    }

    res.json(template);

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};

exports.useTemplate = async (
  req,
  res
) => {
  try {

    const { id } =
      req.params;

    if (
      !mongoose.Types.ObjectId.isValid(id)
    ) {
      return res.status(400).json({
        message:
          "Invalid Template ID",
      });
    }

    const template =
      await Task.findOne({
        _id: id,

        userId: req.user.id,

        isTemplate: true,
      });

    if (!template) {
      return res.status(404).json({
        message:
          "Template not found",
      });
    }

    const task =
      await Task.create({
        userId: req.user.id,

        title:
          template.title,

        description:
          template.description,

        category:
          template.category,

        priority:
          template.priority,

        startTime:
          template.startTime,

        endTime:
          template.endTime,

        date:
          req.body.date,

        completed: false,

        isTemplate: false,
      });

    res.status(201).json(task);

  } catch (error) {

    res.status(500).json({
      message: error.message,
    });

  }
};