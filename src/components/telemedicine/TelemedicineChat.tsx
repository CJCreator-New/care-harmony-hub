import { useState } from 'react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Send } from 'lucide-react';

interface Message {
  id: string;
  sender: 'doctor' | 'patient';
  text: string;
  timestamp: Date;
}

interface TelemedicineChatProps {
  patientName: string;
}

export function TelemedicineChat({ patientName }: TelemedicineChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');

  const handleSend = () => {
    if (!newMessage.trim()) return;

    const message: Message = {
      id: Date.now().toString(),
      sender: 'doctor',
      text: newMessage,
      timestamp: new Date(),
    };

    setMessages([...messages, message]);
    setNewMessage('');
  };

  return (
    <div className="flex h-full min-h-64 flex-col">
      <div className="border-b px-4 py-3">
        <h3 className="text-sm font-semibold">Chat</h3>
        <p className="text-sm text-muted-foreground">
          Messages stay on this screen and are not delivered to{' '}
          {patientName.trim() || 'the patient'} yet. Say it on the call.
        </p>
      </div>
      <ol role="log" aria-label="Messages" className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && (
          <li className="py-4 text-center text-sm text-muted-foreground">No messages yet</li>
        )}
        {messages.map((msg) => (
          <li
            key={msg.id}
            className={`flex ${msg.sender === 'doctor' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] break-words rounded-lg px-3 py-2 text-sm ${
                msg.sender === 'doctor' ? 'bg-primary text-primary-foreground' : 'bg-muted'
              }`}
            >
              <p>{msg.text}</p>
              <p className="mt-1 text-xs tabular-nums">{format(msg.timestamp, 'HH:mm')}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex gap-2 border-t p-3">
        <Input
          aria-label="Message"
          placeholder="Type a message..."
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && handleSend()}
        />
        <Button size="icon" onClick={handleSend} aria-label="Send message">
          <Send aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
