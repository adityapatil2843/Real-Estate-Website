import multer from "multer";
import crypto from "crypto";
import fs from "fs";
import path from "path";

const uploadDir = path.resolve("./public/temp");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + crypto.randomBytes(6).toString('hex');
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const fileFilter = (req, file, cb) => {
  if (file.fieldname === "pdf") {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (file.mimetype !== "application/pdf" || ext !== ".pdf") {
      return cb(new Error("Invalid PDF file. Only .pdf files with application/pdf MIME type are allowed."));
    }
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
});

export default upload;
/*
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit for images
  }
});
*/


/*
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit for images
  }
});
*/

