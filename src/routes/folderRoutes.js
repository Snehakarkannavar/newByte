// Express routes for folder CRUD
import express from 'express';
import {
  getFolders,
  getFolderById,
  createFolder,
  updateFolder,
  deleteFolder,
  getUserCreatedFolders,
  getFolderHierarchy,
  getFolderWithImage,
  updateFolderImage
} from '../controllers/folderController.js';

const router = express.Router();

// Basic CRUD routes
router.get('/', getFolders);
router.get('/hierarchy', getFolderHierarchy);
router.get('/user-created', getUserCreatedFolders);
router.get('/:id', getFolderById);
router.post('/', createFolder);
router.put('/:id', updateFolder);
router.delete('/:id', deleteFolder);

// Image-specific routes
router.get('/:id/with-image', getFolderWithImage);
router.put('/:id/image', updateFolderImage);


export default router;