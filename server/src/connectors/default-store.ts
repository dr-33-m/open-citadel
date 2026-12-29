/** The store over the server's own database. */
import { db } from '../db.js';
import { createConnectorStore } from './store.js';

export const connectorStore = createConnectorStore(db);
