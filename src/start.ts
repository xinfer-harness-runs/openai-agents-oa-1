import { createApp } from './server.ts'
createApp().server.listen(Number(process.env.PORT ?? 3000))
