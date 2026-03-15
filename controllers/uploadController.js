const path = require('path');
const { createFile, createJob, findOrCreateUser } = require('../models/jobModel');
const { addJobToQueue } = require('../services/queueService');

const uploadFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const { originalname, path: filePath, size, mimetype } = req.file;
    const ext = path.extname(originalname).toLowerCase().replace('.', '');

    if (!['pdf', 'txt'].includes(ext)) {
      return res.status(400).json({ error: 'Only PDF and TXT files are supported.' });
    }

    const maxSize = (parseInt(process.env.MAX_FILE_SIZE_MB) || 10) * 1024 * 1024;
    if (size > maxSize) {
      return res.status(400).json({ error: `File size exceeds ${process.env.MAX_FILE_SIZE_MB || 10}MB limit.` });
    }

    // Optional: find/create user from request body
    let userId = null;
    if (req.body.email && req.body.name) {
      const user = await findOrCreateUser({ name: req.body.name, email: req.body.email });
      userId = user.id;
    }

    // Save file record to DB
    const file = await createFile({
      userId,
      originalName: originalname,
      filePath,
      fileType: ext,
      fileSize: size,
    });

    // Create job record
    const job = await createJob(file.id);

    // Push job to Redis queue
    await addJobToQueue(job.id, file.id, filePath, ext);

    res.status(201).json({
      message: 'File uploaded successfully. Processing started.',
      jobId: job.id,
      fileId: file.id,
      fileName: originalname,
      fileSize: size,
      status: 'pending',
    });

  } catch (err) {
    console.error('Upload error:', err.message);
    res.status(500).json({ error: 'File upload failed. Please try again.' });
  }
};

module.exports = { uploadFile };
