import { Component, ElementRef, ViewChild, AfterViewInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-chatbot',
  standalone: true,
  imports: [FormsModule, CommonModule],
  templateUrl: './chatbot.component.html',
  styleUrls: ['./chatbot.component.css']
})
export class ChatbotComponent implements AfterViewInit {
  userMessage: string = '';
  messages: { sender: 'user' | 'bot'; text: string }[] = [];

  @ViewChild('messagesContainer') private messagesContainer!: ElementRef;

  ngAfterViewInit() {
    this.scrollToBottom();
  }

  sendMessage() {
    if (!this.userMessage.trim()) return;

    this.messages.push({ sender: 'user', text: this.userMessage });
    this.messages.push({ sender: 'bot', text: `You said: ${this.userMessage}` });

    this.userMessage = '';

    // Scroll AFTER Angular updates DOM
    setTimeout(() => this.scrollToBottom(), 0);
  }

  private scrollToBottom() {
    try {
      const container = this.messagesContainer.nativeElement;
      container.scrollTop = container.scrollHeight;
    } catch (err) {
      console.error('Scroll error:', err);
    }
  }
}
