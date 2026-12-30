// Imported first, so later imports see the variables.
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });
