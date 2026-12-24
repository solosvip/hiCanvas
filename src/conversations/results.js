import { imageApi } from '../image-models/client.js'

// The open board's generated pictures, newest first: { src, createdAt }.
export const listImageResults = async () => (await imageApi('/api/images/results')).images
