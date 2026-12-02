import { Stack } from 'expo-router';

const AssistantLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="qr/[sessionId]" />
    </Stack>
  );
};

export default AssistantLayout;
