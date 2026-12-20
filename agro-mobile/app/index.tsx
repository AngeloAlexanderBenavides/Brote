import React from 'react';
import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/stores/useAuthStore';

export default function IndexScreen() {
  const session = useAuthStore((s) => s.session);
  return <Redirect href={session ? '/(tabs)/crops' : '/(auth)/login'} />;
}
