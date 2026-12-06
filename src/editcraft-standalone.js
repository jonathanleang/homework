import { mount } from 'svelte'
import './app.css'
import EditCraftStandalone from './EditCraftStandalone.svelte'

const app = mount(EditCraftStandalone, {
  target: document.getElementById('app'),
})

export default app
