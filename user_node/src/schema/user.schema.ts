import { z } from 'zod';


const registerSchema = z.object({
    name: z.string(),
    email: z.string(),
    password: z.string().min(6),
})

type RegisterInput = z.infer<typeof registerSchema>;

export { registerSchema, type RegisterInput };