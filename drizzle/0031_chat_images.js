export default `CREATE TABLE \`chat_images\` (
	\`id\` text PRIMARY KEY NOT NULL,
	\`session_id\` text NOT NULL,
	\`message_id\` text NOT NULL,
	\`path\` text NOT NULL,
	\`mime_type\` text NOT NULL,
	\`width\` integer NOT NULL,
	\`height\` integer NOT NULL,
	\`position\` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX \`chat_images_session_idx\` ON \`chat_images\` (\`session_id\`);`;
