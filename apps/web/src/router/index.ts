import { createRouter, createWebHistory } from 'vue-router';
import PlayerView from '../views/PlayerView.vue';
import ProfileView from '../views/ProfileView.vue';
import SettingsView from '../views/SettingsView.vue';

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'player', component: PlayerView },
    { path: '/profile', name: 'profile', component: ProfileView },
    { path: '/settings', name: 'settings', component: SettingsView },
  ],
});
