import { apiPost } from '../core/api-client.js';

export async function submitPet() {
  return apiPost('/api/pets');
}
